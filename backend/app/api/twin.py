"""Digital twin — noise profiles, calibration snapshots, and IBM hardware.

Additive router: nothing here touches `simulation.py` or `lab.py`. Three
ways to get a noise profile, one way to run it:

  preset            -> already registered, just pick a name
  manual simulation -> POST /twin/manual        (operator-typed physics)
  digital twin       -> POST /twin/snapshot/upload   (offline replay)
                      -> POST /twin/snapshot/capture  (live IBM pull)
                      -> POST /twin/snapshot/{name}/activate

...then POST /twin/run with whichever profile name resulted.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..quantum import twin_engine as twin
from ..schemas import SessionUser
from ..security import current_user, require

router = APIRouter(prefix="/twin", tags=["digital-twin"])


def _fail(exc: twin.TwinError) -> dict[str, Any]:
    from fastapi import HTTPException

    raise HTTPException(status_code=400, detail={"code": exc.code, "message": exc.message})


# --------------------------------------------------------------------------
# Profiles
# --------------------------------------------------------------------------


@router.get("/profiles")
def list_profiles(user: SessionUser = Depends(current_user)) -> list[dict[str, Any]]:
    return twin.list_profiles()


@router.get("/profiles/{name}")
def get_profile(name: str, user: SessionUser = Depends(current_user)) -> dict[str, Any]:
    try:
        return twin.get_profile_info(name)
    except twin.TwinError as exc:
        return _fail(exc)


# --------------------------------------------------------------------------
# Manual simulation
# --------------------------------------------------------------------------


class ManualProfileRequest(BaseModel):
    name: str = Field(min_length=1, max_length=64)
    t1_us: float = Field(gt=0)
    t2_us: float = Field(gt=0)
    gate_time_ns: float = Field(ge=0)
    gate_error: float = Field(ge=0, le=1)
    readout_error_01: float = Field(ge=0, le=1)
    readout_error_10: float = Field(ge=0, le=1)


@router.post("/manual")
def create_manual_profile(
    body: ManualProfileRequest, user: SessionUser = Depends(require("configure"))
) -> dict[str, Any]:
    try:
        return twin.register_manual_profile(
            body.name,
            body.t1_us,
            body.t2_us,
            body.gate_time_ns,
            body.gate_error,
            body.readout_error_01,
            body.readout_error_10,
        )
    except twin.TwinError as exc:
        return _fail(exc)


# --------------------------------------------------------------------------
# IBM Quantum status + calibration snapshots
# --------------------------------------------------------------------------


@router.get("/ibm/status")
def ibm_status(user: SessionUser = Depends(current_user)) -> dict[str, Any]:
    return twin.ibm_status()


class CaptureSnapshotRequest(BaseModel):
    backend_name: str
    qubit: int = Field(ge=0, default=0)
    save_as: str | None = None


@router.post("/snapshot/capture")
def capture_snapshot(
    body: CaptureSnapshotRequest, user: SessionUser = Depends(require("configure"))
) -> dict[str, Any]:
    """Live pull from IBM Quantum. Requires the server to have IQP_API_TOKEN
    and IQP_INSTANCE configured -- credentials are never accepted here."""
    try:
        return twin.capture_live_snapshot(body.backend_name, body.qubit, save_as=body.save_as)
    except twin.TwinError as exc:
        return _fail(exc)


class UploadSnapshotRequest(BaseModel):
    snapshot: dict[str, Any]
    save_as: str | None = None


@router.post("/snapshot/upload")
def upload_snapshot(
    body: UploadSnapshotRequest, user: SessionUser = Depends(require("configure"))
) -> dict[str, Any]:
    """Offline replay path: register a calibration_snapshot.json the
    operator already has. No network or IBM credentials required."""
    try:
        return twin.upload_snapshot(body.snapshot, save_as=body.save_as)
    except twin.TwinError as exc:
        return _fail(exc)


@router.get("/snapshot/list")
def list_snapshots(user: SessionUser = Depends(current_user)) -> list[dict[str, Any]]:
    return twin.list_snapshots()


class ActivateSnapshotRequest(BaseModel):
    profile_name: str | None = None


@router.post("/snapshot/{saved_as}/activate")
def activate_snapshot(
    saved_as: str,
    body: ActivateSnapshotRequest,
    user: SessionUser = Depends(require("configure")),
) -> dict[str, Any]:
    """Turn a saved snapshot into a runnable noise profile."""
    try:
        return twin.activate_twin(saved_as, profile_name=body.profile_name)
    except twin.TwinError as exc:
        return _fail(exc)


# --------------------------------------------------------------------------
# Live hardware execution
# --------------------------------------------------------------------------


class LiveHardwareRequest(BaseModel):
    backend_name: str
    n_qubits: int = Field(ge=1, le=100, default=20)
    qubit: int = Field(ge=0, default=0)
    seed: int | None = None
    shots_per_photon: int = Field(ge=1, le=8, default=1)
    confirm: bool = False


@router.post("/hardware/run")
def run_on_hardware(
    body: LiveHardwareRequest, user: SessionUser = Depends(require("configure"))
) -> dict[str, Any]:
    """Submit a real, capped BB84 batch to IBM hardware. `confirm` must be
    explicitly true -- this costs queue time and instance usage, unlike the
    free offline twin replay."""
    try:
        return twin.run_live_hardware(
            body.backend_name,
            body.n_qubits,
            qubit=body.qubit,
            seed=body.seed,
            shots_per_photon=body.shots_per_photon,
            confirm=body.confirm,
        )
    except twin.TwinError as exc:
        return _fail(exc)


# --------------------------------------------------------------------------
# Running the protocol / cross-validation
# --------------------------------------------------------------------------


class RunRequest(BaseModel):
    n_qubits: int = Field(ge=2, le=20000, default=1000)
    noise_profile: str = "ideal"
    backend: str = Field(default="qiskit", pattern="^(qiskit|cirq)$")
    seed: int | None = None
    qber_threshold: float = Field(ge=0.01, le=0.5, default=0.11)


@router.post("/run")
def run(body: RunRequest, user: SessionUser = Depends(require("simulate"))) -> dict[str, Any]:
    try:
        return twin.run(
            body.n_qubits,
            noise_profile=body.noise_profile,
            backend=body.backend,
            seed=body.seed,
            qber_threshold=body.qber_threshold,
        )
    except twin.TwinError as exc:
        return _fail(exc)


class CrossValidateRequest(BaseModel):
    noise_profile: str = "ideal"
    n_qubits: int = Field(ge=100, le=20000, default=2000)
    seed: int | None = None


@router.post("/cross-validate")
def cross_validate(
    body: CrossValidateRequest, user: SessionUser = Depends(require("simulate"))
) -> dict[str, Any]:
    """Runs the same profile on Qiskit and Cirq independently, plus the
    closed-form analytic prediction, so a result can be shown alongside its
    own agreement check."""
    try:
        return twin.cross_validate(body.noise_profile, n_qubits=body.n_qubits, seed=body.seed)
    except twin.TwinError as exc:
        return _fail(exc)
