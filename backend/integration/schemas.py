"""Optional API payloads for Adaptive Eve + Bell/CHSH (additive only).

These models are for Member 4 to embed in experiment responses.
Missing data => null / omit — existing clients keep working.
Does not modify qkd_security adaptive_duel or two_tier logic.
"""

from __future__ import annotations

from typing import List, Optional, Tuple

from pydantic import BaseModel, Field


# (iteration, p, detection_rate)
ConvergencePoint = Tuple[int, float, float]


class AdaptiveEvePayload(BaseModel):
    """Mirrors AdaptiveComparisonResult fields for REST/WebSocket."""

    convergence_static: List[ConvergencePoint] = Field(default_factory=list)
    convergence_wilson: List[ConvergencePoint] = Field(default_factory=list)
    p_star_static: float
    p_star_wilson: float
    security_score: float
    verdict: str


class BellTestPayload(BaseModel):
    """Mirrors TwoTierResult Bell/CHSH fields for REST/WebSocket."""

    qber: float
    chsh_value: Optional[float] = None
    bell_status: str
    qber_status: str
    final_verdict: str
    bell_fraction_used: float
    reasons: List[str] = Field(default_factory=list)


class ExperimentResultExt(BaseModel):
    """Additive experiment envelope.

    Put your existing experiment fields alongside these optional blocks.
    When adaptive mode is not selected, leave adaptive_eve=null.
    When Bell-test is off / absent, leave bell_test=null.
    """

    adaptive_eve: Optional[AdaptiveEvePayload] = None
    bell_test: Optional[BellTestPayload] = None

    model_config = {
        "extra": "allow",  # allow Member 4 to attach legacy fields without breaking
    }
