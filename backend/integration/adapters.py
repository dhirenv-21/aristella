"""Map qkd_security module outputs -> API payloads (no recomputation).

Consume only AdaptiveComparisonResult / TwoTierResult (or None).
If data is unavailable, return None so the UI can show "Not Available".
"""

from __future__ import annotations

from typing import Any, Optional

from qkd_security.adaptive_duel import AdaptiveComparisonResult
from qkd_security.two_tier import TwoTierResult

from .schemas import AdaptiveEvePayload, BellTestPayload, ExperimentResultExt


def from_adaptive_comparison(
    result: Optional[AdaptiveComparisonResult],
) -> Optional[AdaptiveEvePayload]:
    """Convert Adaptive Eve comparison output to API payload. O(iters)."""
    if result is None:
        return None
    return AdaptiveEvePayload(
        convergence_static=list(result.convergence_static),
        convergence_wilson=list(result.convergence_wilson),
        p_star_static=float(result.p_star_static),
        p_star_wilson=float(result.p_star_wilson),
        security_score=float(result.security_score),
        verdict=str(result.verdict),
    )


def from_two_tier(result: Optional[TwoTierResult]) -> Optional[BellTestPayload]:
    """Convert two-tier / Bell output to API payload. O(1).

    If Bell was disabled, still returns a payload (chsh_value may be null)
    so the dashboard can show status text; pass None to hide entirely.
    """
    if result is None:
        return None
    return BellTestPayload(
        qber=float(result.qber),
        chsh_value=None if result.chsh_value is None else float(result.chsh_value),
        bell_status=str(result.bell_status),
        qber_status=str(result.qber_status),
        final_verdict=str(result.final_verdict),
        bell_fraction_used=float(result.bell_fraction_used),
        reasons=list(result.reasons or []),
    )


def build_experiment_ext(
    *,
    adaptive: Optional[AdaptiveComparisonResult] = None,
    two_tier: Optional[TwoTierResult] = None,
    include_bell_when_disabled: bool = False,
    extra: Optional[dict[str, Any]] = None,
) -> ExperimentResultExt:
    """Assemble optional blocks for an experiment response. O(1) + copy.

    - adaptive mode not selected → leave adaptive=None → adaptive_eve null
    - Bell off: set include_bell_when_disabled=False (default) to omit bell_test
    - extra: legacy/existing experiment fields (qber, attack, …) merged in
    """
    adaptive_eve = from_adaptive_comparison(adaptive)

    bell_test: Optional[BellTestPayload] = None
    if two_tier is not None:
        if two_tier.enabled or include_bell_when_disabled:
            bell_test = from_two_tier(two_tier)

    payload = ExperimentResultExt(adaptive_eve=adaptive_eve, bell_test=bell_test)
    if extra:
        # Preserve backward-compatible legacy fields without schema churn.
        return ExperimentResultExt(**{**extra, **payload.model_dump()})
    return payload
