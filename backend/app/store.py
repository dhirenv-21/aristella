"""In-memory cache of recent runs.

Distilled key material never leaves the process — the REST layer exposes only
previews and gated decryption results, never the raw key.
"""

from __future__ import annotations

from collections import OrderedDict

from .quantum.bb84 import SimulationResult


class SessionStore:
    def __init__(self, capacity: int = 64) -> None:
        self._items: OrderedDict[str, tuple[SimulationResult, str]] = OrderedDict()
        self._capacity = capacity
        self._latest: str | None = None

    def put(self, result: SimulationResult, operator: str = "alice") -> None:
        self._items[result.session_id] = (result, operator)
        self._items.move_to_end(result.session_id)
        self._latest = result.session_id
        while len(self._items) > self._capacity:
            self._items.popitem(last=False)

    def get(self, session_id: str) -> SimulationResult | None:
        entry = self._items.get(session_id)
        return entry[0] if entry else None

    def operator(self, session_id: str) -> str:
        entry = self._items.get(session_id)
        return entry[1] if entry else "alice"

    @property
    def latest(self) -> SimulationResult | None:
        return self.get(self._latest) if self._latest else None


session_store = SessionStore()
