"""Live simulation hub.

Every connected station (Alice, Bob, Eve, Observer) subscribes to the same
event bus, so a transmission started at Alice's console animates on Bob's
screen at the same time. One run is active at a time — this is a single
optical bench, not a multi-tenant service.
"""

from __future__ import annotations

import asyncio
import contextlib
from dataclasses import dataclass, field
from typing import Any

from fastapi import WebSocket

from ..quantum.bb84 import SimulationParams, SimulationResult, run_simulation
from ..store import session_store


# Clients that joined before sessions existed, or that connect without a session
# claim, all share this bench. Keeping one shared room means the automatic-mode
# demo still works with a bare role token.
DEFAULT_ROOM = "bench"


@dataclass
class Subscriber:
    socket: WebSocket
    role: str = "observer"
    callsign: str = "Observer"
    # Which bench this window is watching. Events never cross rooms.
    room: str = DEFAULT_ROOM


@dataclass
class RunState:
    """Playback control for the currently streaming simulation."""

    session_id: str
    total: int
    cursor: int = 0
    speed: float = 1.0
    paused: bool = False
    # The bench this run is playing on; every run event goes only there.
    room: str = DEFAULT_ROOM
    resume_event: asyncio.Event = field(default_factory=asyncio.Event)

    def __post_init__(self) -> None:
        self.resume_event.set()


class SimulationHub:
    def __init__(self) -> None:
        self._subscribers: list[Subscriber] = []
        self._lock = asyncio.Lock()
        # Keyed by room: each session's bench runs its own Automatic playback
        # independently, so starting a run in one room never touches another.
        self._tasks: dict[str, asyncio.Task[None]] = {}
        self._states: dict[str, RunState] = {}
        self._on_complete = None  # set by routes: called with SimulationResult

    # -- connection lifecycle ---------------------------------------------

    async def connect(
        self, socket: WebSocket, role: str, callsign: str, room: str = DEFAULT_ROOM
    ) -> Subscriber:
        await socket.accept()
        sub = Subscriber(socket=socket, role=role, callsign=callsign, room=room)
        async with self._lock:
            self._subscribers.append(sub)
        await self._send(
            sub, "connection_ready", self.status_payload(role=role, callsign=callsign, room=room)
        )
        await self.broadcast("presence_updated", self.presence_payload(room), room=room)
        return sub

    async def disconnect(self, sub: Subscriber) -> None:
        async with self._lock:
            if sub in self._subscribers:
                self._subscribers.remove(sub)
        await self.broadcast("presence_updated", self.presence_payload(sub.room), room=sub.room)

    def presence_payload(self, room: str = DEFAULT_ROOM) -> dict[str, Any]:
        members = [s for s in self._subscribers if s.room == room]
        return {
            "stations": [{"role": s.role, "callsign": s.callsign} for s in members],
            "count": len(members),
        }

    def status_payload(
        self, role: str = "", callsign: str = "", room: str = DEFAULT_ROOM
    ) -> dict[str, Any]:
        task = self._tasks.get(room)
        state = self._states.get(room)
        return {
            "role": role,
            "callsign": callsign,
            "room": room,
            "running": task is not None and not task.done(),
            "paused": state.paused if state else False,
            "speed": state.speed if state else 1.0,
            "session_id": state.session_id if state else None,
            "progress": (state.cursor / max(1, state.total)) if state else 0.0,
            "stations": self.presence_payload(room)["stations"],
        }

    # -- messaging ---------------------------------------------------------

    async def _send(self, sub: Subscriber, event_type: str, payload: dict[str, Any]) -> None:
        with contextlib.suppress(Exception):
            await sub.socket.send_json({"type": event_type, "payload": payload})

    async def broadcast(
        self, event_type: str, payload: dict[str, Any], room: str | None = None
    ) -> None:
        """Send to one bench, or to every bench when `room` is omitted.

        A protocol step belongs to the session that produced it, so callers pass
        the room. Broadcasting everywhere is reserved for the shared automatic
        bench, where there is only one.
        """
        message = {"type": event_type, "payload": payload}
        async with self._lock:
            targets = [
                s for s in self._subscribers if room is None or s.room == room
            ]
        dead: list[Subscriber] = []
        for sub in targets:
            try:
                await sub.socket.send_json(message)
            except Exception:
                dead.append(sub)
        if dead:
            async with self._lock:
                for sub in dead:
                    if sub in self._subscribers:
                        self._subscribers.remove(sub)

    # -- playback control --------------------------------------------------

    async def start(
        self, params: SimulationParams, operator: str = "alice", room: str = DEFAULT_ROOM
    ) -> None:
        await self.stop(room)
        result = await asyncio.to_thread(run_simulation, params)
        if params.message:
            result.params["_plaintext"] = params.message
        session_store.put(result, operator=operator)
        if self._on_complete is not None:
            await asyncio.to_thread(self._on_complete, result, operator)

        self._states[room] = RunState(
            session_id=result.session_id, total=len(result.events), room=room
        )
        await self.broadcast(
            "run_started",
            {
                "session_id": result.session_id,
                "total_events": len(result.events),
                "params": result.params,
                "operator": operator,
            },
            room=room,
        )
        self._tasks[room] = asyncio.create_task(self._stream(result, room))

    async def _stream(self, result: SimulationResult, room: str) -> None:
        state = self._states[room]
        try:
            for event in result.events:
                await state.resume_event.wait()
                state.cursor = event["seq"] + 1
                await self.broadcast(
                    event["type"], event["payload"] | {"seq": event["seq"]}, room=state.room
                )
                await asyncio.sleep(self._delay(event["type"], state.speed))
            await self.broadcast(
                "run_finished",
                {
                    "session_id": result.session_id,
                    "summary": result.summary,
                    "encrypted": result.encrypted,
                },
                room=state.room,
            )
        except asyncio.CancelledError:
            await self.broadcast(
                "run_aborted", {"session_id": result.session_id}, room=state.room
            )
            raise

    @staticmethod
    def _delay(event_type: str, speed: float) -> float:
        """Per-event pacing so the animation reads as a physical process."""
        base = {
            "photon_created": 0.010,
            "photon_sent": 0.014,
            "photon_intercepted": 0.010,
            "photon_measured": 0.014,
            "basis_matched": 0.008,
            "basis_mismatch": 0.006,
            "qber_updated": 0.030,
            "secure_key_updated": 0.30,
            "attack_started": 0.45,
            "attack_finished": 0.35,
            "authentication_verified": 0.45,
            "authentication_failed": 0.55,
            "simulation_completed": 0.25,
        }.get(event_type, 0.010)
        return base / max(0.1, speed)

    async def pause(self, room: str = DEFAULT_ROOM) -> None:
        state = self._states.get(room)
        if state:
            state.paused = True
            state.resume_event.clear()
            await self.broadcast("run_paused", {"session_id": state.session_id}, room=room)

    async def resume(self, room: str = DEFAULT_ROOM) -> None:
        state = self._states.get(room)
        if state:
            state.paused = False
            state.resume_event.set()
            await self.broadcast("run_resumed", {"session_id": state.session_id}, room=room)

    async def set_speed(self, speed: float, room: str = DEFAULT_ROOM) -> None:
        state = self._states.get(room)
        if state:
            state.speed = max(0.1, min(8.0, speed))
            await self.broadcast(
                "run_speed_changed",
                {"session_id": state.session_id, "speed": state.speed},
                room=room,
            )

    async def stop(self, room: str = DEFAULT_ROOM) -> None:
        task = self._tasks.get(room)
        if task and not task.done():
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task
        self._tasks.pop(room, None)
        state = self._states.pop(room, None)
        if state:
            state.resume_event.set()


hub = SimulationHub()
