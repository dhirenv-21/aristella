"""WebSocket endpoint driving the live optical bench."""

from __future__ import annotations

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..quantum.attacks import AttackStrategy
from ..quantum.bb84 import SimulationParams
from ..security import decode_token
from ..service import persist_result
from ..sessions import registry
from .manager import DEFAULT_ROOM, hub

router = APIRouter()

hub._on_complete = persist_result  # noqa: SLF001 — deliberate wiring seam


@router.websocket("/ws/simulation")
async def simulation_socket(websocket: WebSocket, token: str = "") -> None:
    user = decode_token(token) if token else None
    role = user.role if user else "observer"
    callsign = user.callsign if user else "Observer"
    # The room comes from the signed token, never from a query parameter, so a
    # window cannot listen in on a session it did not join.
    room = (user.session_id if user and user.session_id else DEFAULT_ROOM)

    # Track liveness on the participant so the roster can show who is actually
    # at their console, without that ever affecting who *owns* the seat.
    found = registry.find_by_ticket(user.ticket) if user and user.ticket else None
    if found is not None:
        comms, participant = found
        participant.connections += 1
        comms.touch()
        await hub.broadcast("session_presence", {"session": comms.as_dict()}, room=room)

    sub = await hub.connect(websocket, role=role, callsign=callsign, room=room)
    try:
        while True:
            message = await websocket.receive_json()
            action = message.get("action")

            if action == "start":
                # Alice starts a live transmission; Eve is also allowed to run one
                # from the Attack Lab so she can trigger her own armed scenario
                # without waiting on Alice (see roles.ts STEP_OWNER for "attack").
                if user is None or not (
                    "simulate" in user.permissions or "attack" in user.permissions
                ):
                    await hub._send(  # noqa: SLF001
                        sub,
                        "command_rejected",
                        {"action": action, "reason": "This station cannot start a transmission."},
                    )
                    continue
                payload = message.get("params") or {}
                params = SimulationParams(
                    photon_count=int(payload.get("photon_count", 128)),
                    attack=AttackStrategy(payload.get("attack", "none")),
                    attack_strength=float(payload.get("attack_strength", 1.0)),
                    channel_noise=float(payload.get("channel_noise", 0.02)),
                    qber_threshold=float(payload.get("qber_threshold", 0.11)),
                    sample_fraction=float(payload.get("sample_fraction", 0.25)),
                    message=payload.get("message") or None,
                    seed=payload.get("seed"),
                )
                await hub.start(params, operator=role, room=room)

            elif action == "pause":
                await hub.pause(room=room)
            elif action == "resume":
                await hub.resume(room=room)
            elif action == "stop":
                await hub.stop(room=room)
                await hub.broadcast("run_stopped", {}, room=room)
            elif action == "speed":
                await hub.set_speed(float(message.get("value", 1.0)), room=room)
            elif action == "ping":
                await hub._send(sub, "pong", {"t": message.get("t")})  # noqa: SLF001
            elif action == "status":
                await hub._send(  # noqa: SLF001
                    sub, "status", hub.status_payload(role=role, callsign=callsign, room=room)
                )
    except WebSocketDisconnect:
        pass
    finally:
        if found is not None:
            comms, participant = found
            participant.connections = max(0, participant.connections - 1)
            await hub.broadcast("session_presence", {"session": comms.as_dict()}, room=room)
        await hub.disconnect(sub)
