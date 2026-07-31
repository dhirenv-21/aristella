"""Digital twin service layer.

Thin, backend-facing wrapper around the vendored `quantum_core` package
(Member 1's engine). This module owns three things the API layer needs and
`quantum_core` itself deliberately doesn't know about:

1. Where snapshot JSON files live on disk for this deployment.
2. Turning `quantum_core`'s exceptions into messages an operator console can
   show directly, instead of leaking stack traces.
3. A small in-memory registry of what's been loaded this session, so the API
   can list "available profiles" without re-reading files each time.

Three ways a noise profile can come into existence, all converging on the
same `run_full_protocol()` call afterwards:

- **Preset** — one of `quantum_core`'s built-in profiles (`ideal`,
  `ibm_manila_like`, `ibm_brisbane_like`).
- **Manual** — an operator types T1/T2/gate error/readout error directly.
  This is `quantum_core.register_custom_profile()` with no hardware
  provenance attached.
- **Digital twin** — a calibration snapshot, either uploaded (offline
  replay) or captured live from IBM Quantum. This carries full provenance
  (backend, qubit, capture time, staleness) all the way to the API response.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import quantum_core as qc
from quantum_core import ibm_hardware as qc_ibm

SNAPSHOT_DIR = Path(__file__).resolve().parent.parent.parent / "data" / "calibration_snapshots"
SNAPSHOT_DIR.mkdir(parents=True, exist_ok=True)

HARDWARE_RESULT_DIR = Path(__file__).resolve().parent.parent.parent / "data" / "hardware_results"
HARDWARE_RESULT_DIR.mkdir(parents=True, exist_ok=True)


class TwinError(Exception):
    """Raised for any twin-engine failure the API should surface to the operator."""

    def __init__(self, message: str, code: str = "twin_error") -> None:
        super().__init__(message)
        self.message = message
        self.code = code


# --------------------------------------------------------------------------
# Profile listing
# --------------------------------------------------------------------------


def list_profiles() -> list[dict[str, Any]]:
    """Every profile currently usable by name: built-ins plus anything
    registered this session (manual profiles and loaded/captured twins)."""
    return [qc.get_profile(name).describe() for name in qc.available_profiles()]


def get_profile_info(name: str) -> dict[str, Any]:
    try:
        return qc.get_profile(name).describe()
    except ValueError as exc:
        raise TwinError(str(exc), "unknown_profile") from exc


# --------------------------------------------------------------------------
# Manual simulation — operator-typed physics, no hardware involved
# --------------------------------------------------------------------------


def register_manual_profile(
    name: str,
    t1_us: float,
    t2_us: float,
    gate_time_ns: float,
    gate_error: float,
    readout_error_01: float,
    readout_error_10: float,
) -> dict[str, Any]:
    """The "manual simulation" mode: an operator dials in T1/T2/error rates
    by hand instead of pulling them from a real backend. Physically invalid
    combinations (e.g. T2 > 2*T1) are rejected with the same validation the
    twin itself uses, rather than silently clamped, since a manually-typed
    value should mean exactly what was typed.
    """
    if name in ("ideal", "ibm_manila_like", "ibm_brisbane_like"):
        raise TwinError(f"'{name}' is a reserved built-in profile name.", "reserved_name")
    try:
        profile = qc.register_custom_profile(
            name,
            t1_us=t1_us,
            t2_us=t2_us,
            gate_time_ns=gate_time_ns,
            gate_error=gate_error,
            readout_error_01=readout_error_01,
            readout_error_10=readout_error_10,
        )
    except ValueError as exc:
        raise TwinError(str(exc), "invalid_physics") from exc
    return profile.describe()


# --------------------------------------------------------------------------
# Digital twin — calibration snapshots (offline upload or live IBM capture)
# --------------------------------------------------------------------------


def ibm_status() -> dict[str, Any]:
    """Whether this deployment can talk to IBM Quantum at all, and how."""
    return {
        "runtime_installed": qc_ibm.is_ibm_runtime_installed(),
        "configured": qc_ibm.is_ibm_configured(),
    }


def _snapshot_path(label: str) -> Path:
    safe = "".join(c if c.isalnum() or c in "-_." else "_" for c in label)
    return SNAPSHOT_DIR / f"{safe}.json"


def capture_live_snapshot(backend_name: str, qubit: int = 0, *, save_as: str | None = None) -> dict[str, Any]:
    """Pull one qubit's real calibration from IBM Quantum right now.

    Requires `IQP_API_TOKEN` and `IQP_INSTANCE` to be set server-side (never
    accepted from the request body -- credentials never round-trip through
    the browser). Immediately persists the snapshot to disk so it survives a
    backend restart and can be replayed offline afterwards.
    """
    if not qc_ibm.is_ibm_configured():
        raise TwinError(
            "IBM Quantum isn't configured on this server. Set IQP_API_TOKEN "
            "and IQP_INSTANCE in the backend's environment, then restart.",
            "ibm_not_configured",
        )
    try:
        snapshot = qc_ibm.fetch_calibration_snapshot(backend_name, qubit)
    except RuntimeError as exc:
        raise TwinError(str(exc), "ibm_request_failed") from exc

    label = save_as or f"{backend_name}_q{qubit}"
    path = _snapshot_path(label)
    qc.save_calibration_snapshot(snapshot, path)
    return {
        "snapshot": snapshot.to_dict(),
        "saved_as": path.stem,
        "freshness": snapshot.freshness,
    }


def upload_snapshot(payload: dict[str, Any], *, save_as: str | None = None) -> dict[str, Any]:
    """Register a snapshot JSON the operator already has (offline replay
    path -- no IBM credentials needed at all, works entirely disconnected).
    """
    try:
        snapshot = qc.CalibrationSnapshot.from_dict(payload)
    except (TypeError, ValueError, KeyError) as exc:
        raise TwinError(f"Malformed calibration snapshot: {exc}", "malformed_snapshot") from exc

    label = save_as or f"{snapshot.backend_name}_q{snapshot.qubit}"
    path = _snapshot_path(label)
    qc.save_calibration_snapshot(snapshot, path)
    return {
        "snapshot": snapshot.to_dict(),
        "saved_as": path.stem,
        "freshness": snapshot.freshness,
    }


def list_snapshots() -> list[dict[str, Any]]:
    out = []
    for path in sorted(SNAPSHOT_DIR.glob("*.json")):
        try:
            snapshot = qc.load_calibration_snapshot(path)
        except (json.JSONDecodeError, KeyError, TypeError, ValueError):
            continue
        out.append(
            {
                "saved_as": path.stem,
                "backend_name": snapshot.backend_name,
                "qubit": snapshot.qubit,
                "captured_at": snapshot.captured_at,
                "freshness": snapshot.freshness,
            }
        )
    return out


def activate_twin(saved_as: str, *, profile_name: str | None = None) -> dict[str, Any]:
    """Load a saved snapshot and register it as a runnable noise profile.

    This is the step that actually turns a calibration snapshot into
    something `run()` can use by name.
    """
    path = _snapshot_path(saved_as)
    if not path.is_file():
        raise TwinError(f"No saved snapshot named '{saved_as}'.", "not_found")
    snapshot = qc.load_calibration_snapshot(path)
    name = profile_name or f"twin_{saved_as}"
    profile = qc.profile_from_snapshot(snapshot, name)
    return profile.describe()


# --------------------------------------------------------------------------
# Live hardware execution (capped, explicit opt-in — see quantum_core docs)
# --------------------------------------------------------------------------


def run_live_hardware(
    backend_name: str,
    n_qubits: int = 20,
    *,
    qubit: int = 0,
    seed: int | None = None,
    shots_per_photon: int = 1,
    confirm: bool = False,
    save_as: str | None = None,
) -> dict[str, Any]:
    if not qc_ibm.is_ibm_configured():
        raise TwinError(
            "IBM Quantum isn't configured on this server. Set IQP_API_TOKEN "
            "and IQP_INSTANCE in the backend's environment, then restart.",
            "ibm_not_configured",
        )
    from quantum_core.ibm_hardware import run_bb84_sample_on_hardware, save_cached_hardware_result

    try:
        result = run_bb84_sample_on_hardware(
            backend_name,
            n_qubits,
            qubit=qubit,
            seed=seed,
            shots_per_photon=shots_per_photon,
            confirm=confirm,
        )
    except (RuntimeError, ValueError) as exc:
        raise TwinError(str(exc), "hardware_run_failed") from exc

    label = save_as or f"hwrun_{backend_name}_q{qubit}_{result['job_id']}"
    path = HARDWARE_RESULT_DIR / f"{label}.json"
    save_cached_hardware_result(result, path)
    result["saved_as"] = label
    return result


# --------------------------------------------------------------------------
# Running the protocol
# --------------------------------------------------------------------------


def _jsonable(result: dict[str, Any]) -> dict[str, Any]:
    """`run_full_protocol()` returns numpy arrays (bits/bases/results) for
    fast internal use, but those aren't JSON-serializable and shouldn't be
    shipped whole over HTTP for large runs anyway. Convert to plain lists,
    capped, with a preview string matching the convention the rest of this
    backend already uses for key material.
    """
    import numpy as np

    out = dict(result)
    array_cap = 2000
    for key in ("final_key", "match_mask", "alice_bits", "alice_bases", "bob_results", "bob_bases"):
        value = out.get(key)
        if isinstance(value, np.ndarray):
            as_list = value.tolist()
            out[key] = as_list[:array_cap]
            if len(as_list) > array_cap:
                out[f"{key}_truncated"] = True
    if isinstance(result.get("final_key"), np.ndarray):
        out["key_preview"] = "".join(str(int(b)) for b in result["final_key"][:96])
        out["key_length"] = int(result["final_key"].shape[0])
    return out


def run(
    n_qubits: int,
    *,
    noise_profile: str = "ideal",
    backend: str = "qiskit",
    seed: int | None = None,
    qber_threshold: float = 0.11,
) -> dict[str, Any]:
    if noise_profile not in qc.available_profiles():
        raise TwinError(
            f"Unknown noise profile '{noise_profile}'. Available: "
            f"{qc.available_profiles()}",
            "unknown_profile",
        )
    try:
        result = qc.run_full_protocol(
            n_qubits,
            seed=seed,
            noise_profile=noise_profile,
            backend=backend,
            qber_threshold=qber_threshold,
        )
    except ValueError as exc:
        raise TwinError(str(exc), "run_failed") from exc
    return _jsonable(result)


def cross_validate(noise_profile: str, n_qubits: int = 2000, seed: int | None = None) -> dict[str, Any]:
    from quantum_core.validation import cross_validate_profile

    if noise_profile not in qc.available_profiles():
        raise TwinError(f"Unknown noise profile '{noise_profile}'.", "unknown_profile")
    return cross_validate_profile(noise_profile, n_qubits=n_qubits, seed=seed)
