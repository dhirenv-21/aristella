"""Calibration-snapshot digital twin for the BB84 simulator.

The twin is intentionally *snapshot based*: a profile records which IBM
backend supplied its calibration values and when.  A saved snapshot can then
be replayed offline during a presentation, so a live cloud connection is not
required for the core demo.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime, timezone
import json
from pathlib import Path

from .noise_physics import (
    GateCalibration,
    NoiseProfile,
    calibration_freshness,
    register_custom_profile,
)


@dataclass(frozen=True)
class CalibrationSnapshot:
    """One qubit's calibration values, captured from a named backend.

    IBM reports one readout-error estimate rather than separate 0→1 and 1→0
    values.  The twin therefore uses a symmetric readout model and records
    that modelling choice explicitly in ``readout_model``.
    """

    backend_name: str
    qubit: int
    captured_at: str
    t1_us: float
    t2_us: float
    gate_time_ns: float
    gate_error: float
    readout_error: float
    gate_name: str = "x"
    gate_calibrations: dict[str, dict[str, float]] | None = None
    readout_error_01: float | None = None
    readout_error_10: float | None = None
    source: str = "IBM Quantum backend calibration"
    readout_model: str = "symmetric_from_reported_readout_error"

    def __post_init__(self) -> None:
        if not self.backend_name:
            raise ValueError("backend_name must not be empty")
        if self.qubit < 0:
            raise ValueError("qubit must be non-negative")
        for field in ("t1_us", "t2_us", "gate_time_ns"):
            if getattr(self, field) <= 0:
                raise ValueError(f"{field} must be positive")
        for field in ("gate_error", "readout_error"):
            value = getattr(self, field)
            if not 0.0 <= value <= 1.0:
                raise ValueError(f"{field} must be in [0, 1]")
        for field in ("readout_error_01", "readout_error_10"):
            value = getattr(self, field)
            if value is not None and not 0.0 <= value <= 1.0:
                raise ValueError(f"{field} must be in [0, 1] when provided")
        for gate, calibration in (self.gate_calibrations or {}).items():
            if not gate:
                raise ValueError("gate calibration names must not be empty")
            GateCalibration(**calibration)

    @property
    def effective_t2_us(self) -> float:
        """T2 constrained to the physically valid range accepted by the model."""
        return min(self.t2_us, 2 * self.t1_us)

    @property
    def freshness(self) -> dict | None:
        """Age of this snapshot and whether it should be flagged as stale.

        Real backends recalibrate roughly daily, so a snapshot captured
        days or weeks ago can misrepresent the device's current state even
        though it replays perfectly offline. Surfacing this lets a "Twin
        view" panel show a visible staleness warning instead of presenting
        old numbers as if they were live.
        """
        return calibration_freshness(self.captured_at)

    @property
    def is_stale(self) -> bool:
        info = self.freshness
        return bool(info and info.get("is_stale"))

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict) -> "CalibrationSnapshot":
        return cls(**data)

    @property
    def effective_gate_calibrations(self) -> dict[str, GateCalibration]:
        """Gate map with a backwards-compatible single-gate fallback."""
        if self.gate_calibrations:
            return {
                gate: GateCalibration(**calibration)
                for gate, calibration in self.gate_calibrations.items()
            }
        return {self.gate_name: GateCalibration(self.gate_time_ns, self.gate_error)}


def save_calibration_snapshot(snapshot: CalibrationSnapshot, path: str | Path) -> None:
    """Save a portable calibration record. Never stores credentials."""
    Path(path).write_text(json.dumps(snapshot.to_dict(), indent=2), encoding="utf-8")


def load_calibration_snapshot(path: str | Path) -> CalibrationSnapshot:
    return CalibrationSnapshot.from_dict(json.loads(Path(path).read_text(encoding="utf-8")))


def profile_from_snapshot(
    snapshot: CalibrationSnapshot,
    profile_name: str | None = None,
    *,
    register: bool = True,
) -> NoiseProfile:
    """Convert a saved IBM calibration snapshot to the simulator's profile.

    The BB84 simulator currently uses one effective one-qubit gate model for
    both X and H. ``gate_name`` documents the native gate from which that
    effective error and duration were taken.
    """
    name = profile_name or f"twin_{snapshot.backend_name}_q{snapshot.qubit}"
    arguments = (
        name, snapshot.t1_us, snapshot.effective_t2_us, snapshot.gate_time_ns,
        snapshot.gate_error,
        snapshot.readout_error_01 if snapshot.readout_error_01 is not None else snapshot.readout_error,
        snapshot.readout_error_10 if snapshot.readout_error_10 is not None else snapshot.readout_error,
    )
    # Carry the snapshot's provenance (backend, qubit, capture time, readout
    # model) onto the resulting profile. Without this, a profile produced
    # from a real calibration snapshot was indistinguishable from a
    # manually-typed guess by the time it reached run_full_protocol() --
    # the UI had no way to show "this prediction is traceable to backend X,
    # qubit Y, calibrated at time Z" as the docs promise, because that
    # information was silently dropped here.
    metadata = dict(
        source_backend=snapshot.backend_name,
        source_qubit=snapshot.qubit,
        captured_at=snapshot.captured_at,
        readout_model=snapshot.readout_model,
    )
    if register:
        return register_custom_profile(
            *arguments, snapshot.effective_gate_calibrations, **metadata
        )
    return NoiseProfile(*arguments, snapshot.effective_gate_calibrations, **metadata)


def make_snapshot(
    *,
    backend_name: str,
    qubit: int,
    t1_seconds: float,
    t2_seconds: float,
    gate_time_seconds: float,
    gate_error: float,
    readout_error: float,
    gate_name: str = "x",
    gate_calibrations: dict[str, dict[str, float]] | None = None,
    captured_at: datetime | None = None,
) -> CalibrationSnapshot:
    """Create a normalized snapshot from provider values expressed in SI units."""
    timestamp = captured_at or datetime.now(timezone.utc)
    if isinstance(timestamp, str):
        parsed = datetime.fromisoformat(timestamp)
    else:
        parsed = timestamp
    if parsed.tzinfo is None:
        # IBM's backend.properties().last_update_date has been observed as
        # a naive local/UTC datetime depending on client version. Treat a
        # naive value as UTC explicitly rather than letting it silently
        # compare wrong against an aware "now" later (freshness math would
        # otherwise be off by the local UTC offset, or raise).
        parsed = parsed.replace(tzinfo=timezone.utc)
    timestamp_text = parsed.isoformat()
    return CalibrationSnapshot(
        backend_name=backend_name,
        qubit=qubit,
        captured_at=timestamp_text,
        t1_us=t1_seconds * 1e6,
        t2_us=t2_seconds * 1e6,
        gate_time_ns=gate_time_seconds * 1e9,
        gate_error=gate_error,
        readout_error=readout_error,
        gate_name=gate_name,
        gate_calibrations=gate_calibrations,
    )
