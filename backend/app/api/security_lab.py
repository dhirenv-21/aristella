"""The richer attack engine (qkd_security), exposed additively.

Named `security_lab` (not `security`) to avoid colliding with the existing
`app/security.py` auth module. Coexists with `api/simulation.py`'s attack
catalogue -- that one drives the existing event-timeline UI; this one is the
full quantum-backed attack suite from Member 2, for anyone who wants the
deeper analysis (adaptive Eve search, Bell/CHSH, ancilla entanglement).
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..quantum import security_engine as sec
from ..schemas import SessionUser
from ..security import current_user, require

router = APIRouter(prefix="/security-lab", tags=["security-lab"])


def _fail(exc: sec.SecurityEngineError) -> dict[str, Any]:
    raise HTTPException(status_code=400, detail={"code": exc.code, "message": exc.message})


@router.get("/attacks")
def attacks(user: SessionUser = Depends(current_user)) -> list[dict[str, Any]]:
    return sec.attack_catalogue()


class TrialRequest(BaseModel):
    n_qubits: int = Field(ge=2, le=20000, default=1000)
    attack: str = "no_eve"
    engine: str = Field(default="fast", pattern="^(fast|quantum)$")
    fraction: float = Field(ge=0, le=1, default=0.0)
    noise: dict[str, float] | None = None
    threshold: float = Field(ge=0.01, le=0.5, default=0.11)
    seed: int | None = None
    include_timeline: bool = False


@router.post("/run")
def run(body: TrialRequest, user: SessionUser = Depends(require("attack"))) -> dict[str, Any]:
    try:
        return sec.run_security_trial(
            body.n_qubits,
            body.attack,
            engine=body.engine,
            fraction=body.fraction,
            noise=body.noise,
            threshold=body.threshold,
            seed=body.seed,
            include_timeline=body.include_timeline,
        )
    except sec.SecurityEngineError as exc:
        return _fail(exc)


class AncillaRequest(BaseModel):
    n_qubits: int = Field(ge=2, le=20000, default=1000)
    seed: int | None = None


@router.post("/ancilla")
def ancilla(body: AncillaRequest, user: SessionUser = Depends(require("attack"))) -> dict[str, Any]:
    try:
        return sec.run_ancilla(body.n_qubits, seed=body.seed)
    except sec.SecurityEngineError as exc:
        return _fail(exc)


class AdaptiveRequest(BaseModel):
    p_init: float = Field(ge=0, le=1, default=0.10)
    step: float = Field(gt=0, le=0.5, default=0.02)
    n_trials_per_p: int = Field(ge=1, le=200, default=12)
    max_iters: int = Field(ge=1, le=200, default=20)
    n_qubits: int = Field(ge=100, le=20000, default=1500)
    seed: int = 42


@router.post("/adaptive")
def adaptive(body: AdaptiveRequest, user: SessionUser = Depends(require("attack"))) -> dict[str, Any]:
    return sec.run_adaptive(
        p_init=body.p_init,
        step=body.step,
        n_trials_per_p=body.n_trials_per_p,
        max_iters=body.max_iters,
        n_qubits=body.n_qubits,
        seed=body.seed,
    )


class TwoTierRequest(BaseModel):
    n_qubits: int = Field(ge=2, le=20000, default=1500)
    attack: str = "no_eve"
    bell_enabled: bool = False
    bell_fraction: float = Field(ge=0, le=1, default=0.1)
    seed: int | None = None


@router.post("/two-tier")
def two_tier(body: TwoTierRequest, user: SessionUser = Depends(require("attack"))) -> dict[str, Any]:
    try:
        return sec.run_two_tier(
            body.n_qubits,
            attack=body.attack,
            bell_enabled=body.bell_enabled,
            bell_fraction=body.bell_fraction,
            seed=body.seed,
        )
    except sec.SecurityEngineError as exc:
        return _fail(exc)
