"""Communication sessions — who is on the bench, and which bench.

Everything in the application belongs to a session: the participants, the
protocol run, the messages, the replay. Nothing is global.

Two rules do most of the work here:

  * **One participant per role.** BB84 has exactly one sender and one receiver.
    Two Alices would not be a busier session, it would be an incoherent one, so
    the second is refused rather than silently sharing the seat. The Observer is
    the exception: any number of people may watch.
  * **A session is addressed by a code a human can read aloud.** Join codes draw
    from an alphabet with no `0/O` or `1/I`, because the failure this prevents is
    somebody across the room typing the wrong one.
"""

from __future__ import annotations

import secrets
import time
from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Any

# No 0/O, 1/I/L — the characters people confuse when reading a code off a screen.
CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
CODE_LENGTH = 6

ROLES = ("alice", "bob", "eve", "observer")
# Every role is a seat for one person, except the gallery.
EXCLUSIVE_ROLES = ("alice", "bob", "eve")


class SessionError(Exception):
    def __init__(self, message: str, code: str = "session_error") -> None:
        super().__init__(message)
        self.message = message
        self.code = code


def make_code() -> str:
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))


@dataclass
class Participant:
    """One person at one station."""

    role: str
    display_name: str
    # Distinguishes two windows claiming the same seat: the newer join wins and
    # the older token stops being honoured.
    ticket: str = field(default_factory=lambda: secrets.token_urlsafe(8))
    joined_at: float = field(default_factory=time.time)
    connections: int = 0

    @property
    def connected(self) -> bool:
        return self.connections > 0

    def as_dict(self) -> dict[str, Any]:
        return {
            "role": self.role,
            "display_name": self.display_name,
            "connected": self.connected,
            "joined_at": self.joined_at,
        }


@dataclass
class CommsSession:
    """A bench, its participants, and the run currently on it."""

    id: str
    created_at: float = field(default_factory=time.time)
    mode: str = "laboratory"
    # role -> Participant for exclusive seats; observers are held in a list.
    seats: dict[str, Participant] = field(default_factory=dict)
    observers: list[Participant] = field(default_factory=list)
    # The laboratory run currently attached, if any.
    lab_session_id: str | None = None
    # The automatic run currently attached, if any.
    run_session_id: str | None = None
    last_seen: float = field(default_factory=time.time)

    # -- membership --------------------------------------------------------

    def join(self, role: str, display_name: str, *, takeover: bool = False) -> Participant:
        if role not in ROLES:
            raise SessionError(f"'{role}' is not a participant in BB84.", "unknown_role")

        name = (display_name or role.title()).strip()[:32] or role.title()

        if role == "observer":
            participant = Participant(role=role, display_name=name)
            self.observers.append(participant)
            self.touch()
            return participant

        # Occupied means *claimed*, not *currently holding a live socket*. A
        # participant who has just joined has no WebSocket yet, and one whose
        # laptop slept still owns their seat — testing `connected` here would
        # hand Alice's chair to the next person to click during either window,
        # which is the exact collision this guard exists to prevent.
        existing = self.seats.get(role)
        if existing is not None and not takeover:
            raise SessionError(
                f"{role.title()} is already taken in this session"
                f" ({existing.display_name}). Pick another station, or take the"
                " seat over.",
                "role_taken",
            )

        participant = Participant(role=role, display_name=name)
        self.seats[role] = participant
        self.touch()
        return participant

    def leave(self, ticket: str) -> Participant | None:
        for role, participant in list(self.seats.items()):
            if participant.ticket == ticket:
                del self.seats[role]
                self.touch()
                return participant
        for participant in list(self.observers):
            if participant.ticket == ticket:
                self.observers.remove(participant)
                self.touch()
                return participant
        return None

    def participant(self, ticket: str) -> Participant | None:
        for participant in list(self.seats.values()) + self.observers:
            if participant.ticket == ticket:
                return participant
        return None

    def everyone(self) -> list[Participant]:
        return list(self.seats.values()) + self.observers

    def touch(self) -> None:
        self.last_seen = time.time()

    # -- reporting ---------------------------------------------------------

    def taken_roles(self) -> list[str]:
        """Seats that are claimed. `connected` is reported separately, because a
        participant who is momentarily offline has not given up their station."""
        return sorted(self.seats.keys())

    def as_dict(self) -> dict[str, Any]:
        return {
            "session_id": self.id,
            "created_at": self.created_at,
            "mode": self.mode,
            "participants": [p.as_dict() for p in self.everyone()],
            "taken_roles": self.taken_roles(),
            "available_roles": [
                role
                for role in EXCLUSIVE_ROLES
                if role not in self.taken_roles()
            ]
            + ["observer"],
            "lab_session_id": self.lab_session_id,
            "run_session_id": self.run_session_id,
            "participant_count": len(self.everyone()),
        }


class SessionRegistry:
    """Live sessions, newest kept and idle ones evicted."""

    def __init__(self, capacity: int = 64, idle_seconds: float = 60 * 60 * 6) -> None:
        self._items: OrderedDict[str, CommsSession] = OrderedDict()
        self._capacity = capacity
        self._idle_seconds = idle_seconds

    def create(self, mode: str = "laboratory") -> CommsSession:
        self._evict()
        code = make_code()
        while code in self._items:
            code = make_code()
        session = CommsSession(id=code, mode=mode)
        self._items[code] = session
        self._items.move_to_end(code)
        while len(self._items) > self._capacity:
            self._items.popitem(last=False)
        return session

    def get(self, session_id: str) -> CommsSession | None:
        return self._items.get((session_id or "").strip().upper())

    def require(self, session_id: str) -> CommsSession:
        session = self.get(session_id)
        if session is None:
            raise SessionError(
                "No session with that code. Check it with whoever created it — "
                "codes are case-insensitive but must match exactly.",
                "not_found",
            )
        return session

    def find_by_ticket(self, ticket: str) -> tuple[CommsSession, Participant] | None:
        for session in self._items.values():
            participant = session.participant(ticket)
            if participant is not None:
                return session, participant
        return None

    def all(self) -> list[CommsSession]:
        return list(self._items.values())

    def _evict(self) -> None:
        cutoff = time.time() - self._idle_seconds
        for code, session in list(self._items.items()):
            if session.last_seen < cutoff and not session.everyone():
                del self._items[code]


registry = SessionRegistry()
