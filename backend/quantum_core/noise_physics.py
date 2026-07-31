"""
noise_physics.py — backend-agnostic physical noise parameters and derived
quantities. This is the single source of truth for "what does this device
profile physically mean" -- both the Qiskit and Cirq backends build their
own native noise objects FROM these same numbers, which is what makes a
cross-framework comparison meaningful rather than coincidental.

Physical model
--------------
Each profile is defined by:
  t1_us              — T1 relaxation time (energy decay), microseconds
  t2_us              — T2 dephasing time, microseconds (physically t2 <= 2*t1)
  gate_time_ns       — duration of a single-qubit gate, nanoseconds
  gate_error         — depolarizing probability per gate (calibration imperfection
                        beyond pure thermal relaxation, e.g. control pulse error)
  readout_error_01   — P(read 1 | true 0)
  readout_error_10   — P(read 0 | true 1)

From (t1, t2, gate_time) we derive the amplitude-damping parameter (gamma1,
energy decay probability per gate) and phase-damping parameter (gamma_phi,
pure dephasing probability per gate) using the standard relation:

    gamma1    = 1 - exp(-gate_time / T1)
    1/T2      = 1/(2*T1) + 1/T_phi        (T2 <= 2*T1 always, physically)
    gamma_phi = 1 - exp(-gate_time / T_phi)

This is the exact same decomposition Qiskit's `thermal_relaxation_error`
uses internally -- deriving it explicitly here means the Cirq backend can
build an equivalent channel (amplitude_damp + phase_damp) from the SAME
numbers, rather than approximating a differently-parameterized model.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from types import MappingProxyType
from typing import Mapping
import numpy as np

# A calibration snapshot older than this is presented as "stale" -- IBM
# backends are typically recalibrated roughly once a day, so a twin built
# from an older snapshot should say so out loud instead of silently
# presenting numbers as if they were current.
STALE_CALIBRATION_HOURS = 24.0


def calibration_freshness(captured_at: str | None, *, now: datetime | None = None) -> dict | None:
    """Age/staleness info for a profile's ``captured_at`` timestamp.

    Returns ``None`` when there is no timestamp to judge (e.g. a built-in
    or manually-created profile with no hardware provenance). Naive
    timestamps are treated as UTC rather than silently mis-comparing them
    against an aware "now", which would otherwise raise or produce a
    meaningless age.
    """
    if not captured_at:
        return None
    try:
        parsed = datetime.fromisoformat(captured_at)
    except ValueError:
        return {"age_hours": None, "is_stale": None, "error": "unparseable captured_at"}
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    reference = now or datetime.now(timezone.utc)
    age_hours = (reference - parsed).total_seconds() / 3600.0
    return {"age_hours": round(age_hours, 2), "is_stale": age_hours > STALE_CALIBRATION_HOURS}


@dataclass(frozen=True)
class GateCalibration:
    """Calibration for one native one-qubit instruction."""

    duration_ns: float
    error: float

    def __post_init__(self):
        if self.duration_ns < 0:
            raise ValueError("gate duration must be non-negative")
        if not 0.0 <= self.error <= 1.0:
            raise ValueError("gate error must be in [0, 1]")


@dataclass(frozen=True)
class NoiseProfile:
    name: str
    t1_us: float
    t2_us: float
    gate_time_ns: float
    gate_error: float
    readout_error_01: float
    readout_error_10: float
    gate_calibrations: Mapping[str, GateCalibration] = field(default_factory=dict)
    # Provenance metadata, populated only for calibration-snapshot digital
    # twins (see digital_twin.profile_from_snapshot). Left as None for
    # built-in and manually-created profiles, which have no hardware source
    # to trace back to.
    source_backend: str | None = None
    source_qubit: int | None = None
    captured_at: str | None = None
    readout_model: str | None = None

    def __post_init__(self):
        if self.t2_us > 2 * self.t1_us + 1e-9:
            raise ValueError(
                f"Profile '{self.name}': t2_us ({self.t2_us}) cannot exceed "
                f"2*t1_us ({2*self.t1_us}) -- this violates T2 <= 2*T1, a "
                f"physical constraint for real qubits."
            )
        for field_name in ("t1_us", "t2_us", "gate_time_ns"):
            if getattr(self, field_name) <= 0:
                raise ValueError(f"Profile '{self.name}': {field_name} must be positive")
        for field_name in ("gate_error", "readout_error_01", "readout_error_10"):
            val = getattr(self, field_name)
            if not (0.0 <= val <= 1.0):
                raise ValueError(f"Profile '{self.name}': {field_name} must be in [0, 1]")

        calibrations = {}
        for gate, calibration in self.gate_calibrations.items():
            if not gate:
                raise ValueError("gate calibration names must not be empty")
            if not isinstance(calibration, GateCalibration):
                calibration = GateCalibration(**calibration)
            calibrations[gate] = calibration
        object.__setattr__(self, "gate_calibrations", MappingProxyType(calibrations))

    def gate_calibration_for(self, gate_name: str) -> GateCalibration:
        """Return a gate-specific value or the profile's legacy fallback."""
        return self.gate_calibrations.get(
            gate_name, GateCalibration(self.gate_time_ns, self.gate_error)
        )

    @property
    def uses_native_gate_calibrations(self) -> bool:
        """Whether H can be decomposed into calibrated native SX/RZ gates."""
        return "sx" in self.gate_calibrations

    def damping_gammas(self, gate_name: str | None = None) -> tuple[float, float]:
        """Returns (amplitude_damping_gamma, phase_damping_gamma) for one
        gate duration, derived from T1/T2/gate_time."""
        t1_s = self.t1_us * 1e-6
        t2_s = self.t2_us * 1e-6
        gate_s = self.gate_calibration_for(gate_name).duration_ns * 1e-9 if gate_name else self.gate_time_ns * 1e-9

        gamma1 = 1 - np.exp(-gate_s / t1_s)
        if t2_s >= 2 * t1_s - 1e-15:
            gamma_phi = 0.0
        else:
            t_phi = 1.0 / (1.0 / t2_s - 1.0 / (2 * t1_s))
            gamma_phi = 1 - np.exp(-gate_s / t_phi)
        return float(gamma1), float(gamma_phi)

    def analytic_expected_qber(self, n_gates_per_qubit: int = 2) -> float:
        """Closed-form, first-order approximation of the baseline QBER this
        profile should produce with NO eavesdropper present, purely from
        hardware imperfection. Used to sanity-check the Monte Carlo
        simulation against theory (a real validation technique, not just
        'run it and eyeball the number').

        Model: each of the n_gates_per_qubit gates in the circuit (Alice's
        encoding gate + Bob's basis-rotation gate, when present) has an
        independent chance of causing a bit-flip-relevant error via
        amplitude damping, dephasing, or depolarizing gate error. Readout
        error is added as an independent final-stage contribution. This is
        a first-order union-bound-style approximation (errors assumed
        rare and independent), not an exact master-equation solution --
        appropriate for sanity-checking simulation order of magnitude, not
        for precise cryptographic security claims.
        """
        gamma1, gamma_phi = self.damping_gammas()
        # amplitude damping contributes to bit-flip-like error at ~gamma1/2
        # (only relevant to bit-value outcome roughly half the time,
        # depending on state); phase damping only matters when the qubit is
        # in a diagonal-basis superposition, so also weighted ~1/2 on
        # average across random basis choices; depolarizing error flips the
        # outcome with probability ~gate_error/2 (3 equally-likely Pauli
        # errors, only X and Y flip the measured bit in the Z basis).
        per_gate_error = (gamma1 / 2) + (gamma_phi / 2) + (2 * self.gate_error / 3)
        p_no_error_all_gates = (1 - per_gate_error) ** n_gates_per_qubit
        p_gate_stage_error = 1 - p_no_error_all_gates

        mean_readout_error = (self.readout_error_01 + self.readout_error_10) / 2
        # combine independent error sources: P(final wrong) ~ P(gate error) XOR P(readout error)
        p_total = p_gate_stage_error + mean_readout_error - 2 * p_gate_stage_error * mean_readout_error
        return float(p_total)

    def describe(self) -> dict:
        gamma1, gamma_phi = self.damping_gammas()
        freshness = calibration_freshness(self.captured_at)
        return {
            "name": self.name,
            "t1_us": self.t1_us,
            "t2_us": self.t2_us,
            "gate_time_ns": self.gate_time_ns,
            "gate_error": self.gate_error,
            "readout_error_01": self.readout_error_01,
            "readout_error_10": self.readout_error_10,
            "amplitude_damping_gamma_per_gate": round(gamma1, 6),
            "phase_damping_gamma_per_gate": round(gamma_phi, 6),
            "analytic_expected_qber": round(self.analytic_expected_qber(), 5),
            "gate_calibrations": {
                gate: {"duration_ns": calibration.duration_ns, "error": calibration.error}
                for gate, calibration in self.gate_calibrations.items()
            },
            # Digital-twin provenance -- None for built-in/manual profiles.
            # This is what lets a "Twin view" panel show backend, qubit,
            # calibration timestamp, and whether that snapshot is stale,
            # straight off the profile the pipeline already returns.
            "is_digital_twin": self.source_backend is not None,
            "source_backend": self.source_backend,
            "source_qubit": self.source_qubit,
            "captured_at": self.captured_at,
            "readout_model": self.readout_model,
            "calibration_age_hours": freshness["age_hours"] if freshness else None,
            "calibration_is_stale": freshness["is_stale"] if freshness else None,
        }


# ---------------------------------------------------------------------------
# Built-in presets (illustrative values in the range of published
# superconducting-qubit characteristics; not live-fetched calibration data,
# so safe for offline hackathon use -- see quantum.py for how to swap in a
# real IBM calibration snapshot if desired)
# ---------------------------------------------------------------------------
_BUILTIN_PROFILES: dict[str, NoiseProfile] = {
    "ideal": NoiseProfile(
        name="ideal", t1_us=1e9, t2_us=1e9, gate_time_ns=1e-9,
        gate_error=0.0, readout_error_01=0.0, readout_error_10=0.0,
    ),
    "ibm_manila_like": NoiseProfile(
        name="ibm_manila_like", t1_us=100, t2_us=80, gate_time_ns=50,
        gate_error=0.0008, readout_error_01=0.018, readout_error_10=0.022,
    ),
    "ibm_brisbane_like": NoiseProfile(
        name="ibm_brisbane_like", t1_us=180, t2_us=120, gate_time_ns=35,
        gate_error=0.0003, readout_error_01=0.010, readout_error_10=0.012,
    ),
}

_CUSTOM_PROFILES: dict[str, NoiseProfile] = {}

# Bumped every time a custom profile name is (re)registered. Qiskit's and
# Cirq's per-profile simulator/circuit caches key on (name, version) instead
# of name alone, specifically so that re-registering a name -- e.g. reusing
# "presentation_twin" after loading an updated calibration snapshot, which
# is literally the documented workflow -- invalidates the old cached
# simulator instead of silently continuing to simulate the previous
# snapshot's physics under the same name.
_CUSTOM_PROFILE_VERSIONS: dict[str, int] = {}


def get_profile(name: str) -> NoiseProfile:
    if name in _CUSTOM_PROFILES:
        return _CUSTOM_PROFILES[name]
    if name in _BUILTIN_PROFILES:
        return _BUILTIN_PROFILES[name]
    raise ValueError(f"Unknown noise profile '{name}'. Available: {available_profile_names()}")


def profile_version(name: str) -> int:
    """Monotonically increasing version for a custom profile name.

    Built-in profiles are immutable, so they are always version 0. Callers
    that cache per-profile derived state (compiled circuits, simulators)
    should key their cache on (name, profile_version(name)).
    """
    return _CUSTOM_PROFILE_VERSIONS.get(name, 0)


def register_custom_profile(name: str, t1_us: float, t2_us: float, gate_time_ns: float,
                              gate_error: float, readout_error_01: float,
                              readout_error_10: float,
                              gate_calibrations: Mapping[str, GateCalibration] | None = None,
                              *, source_backend: str | None = None,
                              source_qubit: int | None = None,
                              captured_at: str | None = None,
                              readout_model: str | None = None) -> NoiseProfile:
    """Registers a user-defined profile -- e.g. from dashboard sliders, or
    a calibration-snapshot digital twin -- so arbitrary points in the (T1,
    T2, gate_error, readout_error) parameter space can be explored, not
    just the 3 built-in presets. This is what makes a T1-sweep /
    parameter-sensitivity study possible without editing source code.

    Re-registering an existing custom name (e.g. replaying an updated
    calibration snapshot under the same twin name) overwrites the profile
    and bumps its version, which invalidates any cached simulators built
    from the old profile.
    """
    if name in _BUILTIN_PROFILES:
        raise ValueError(f"'{name}' is a reserved built-in profile name; choose another.")
    profile = NoiseProfile(name, t1_us, t2_us, gate_time_ns, gate_error,
                             readout_error_01, readout_error_10,
                             gate_calibrations or {},
                             source_backend=source_backend, source_qubit=source_qubit,
                             captured_at=captured_at, readout_model=readout_model)
    _CUSTOM_PROFILES[name] = profile
    _CUSTOM_PROFILE_VERSIONS[name] = _CUSTOM_PROFILE_VERSIONS.get(name, 0) + 1
    return profile


def available_profile_names() -> list[str]:
    return list(_BUILTIN_PROFILES.keys()) + list(_CUSTOM_PROFILES.keys())
