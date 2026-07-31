"""Two-tier security: existing QBER verdict + optional CHSH/Bell layer.

Toggleable add-on. When disabled, delegates to run_trial with zero Bell side effects.
Does not modify core BB84, attack modes, or Adaptive Eve modules.
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field
from typing import List, Optional, Union

from .bell_test import (
    BellConfig,
    allocate_bell_rounds,
    bell_status_from_s,
    compute_chsh,
    generate_bell_rounds,
)
from .models import AttackType, NoiseConfig, SecurityResult, SecurityVerdict
from .security import DEFAULT_QBER_THRESHOLD
from .simulate import run_trial

# Canonical secure Bell label from bell_test.bell_status_from_s (S > 2.0).
_BELL_SECURE_STATUS = bell_status_from_s(2.1)


@dataclass
class TwoTierResult:
    """Plain combined verdict for frontend (CHSH gauge + Bell panel + QBER)."""

    qber: float
    chsh_value: Optional[float]
    bell_status: str
    qber_status: str
    final_verdict: str
    bell_fraction_used: float
    reasons: List[str] = field(default_factory=list)
    enabled: bool = False
    bb84: Optional[SecurityResult] = None
    chsh_correlations: Optional[dict] = None


def qber_status_from_security(bb84: SecurityResult) -> str:
    """Map BB84 multi-level verdict to QBER tier label. O(1).

    Uses bb84.verdict from security.py (QBER + security_score), not raw qber < threshold.
    """
    if bb84.verdict == SecurityVerdict.SECURE.value:
        return "QBER OK (Secure)"
    return f"QBER fail ({bb84.verdict})"


def combine_two_tier_verdict(
    bb84_verdict: str,
    chsh_value: Optional[float],
    bell_enabled: bool,
) -> tuple[str, str, str, List[str]]:
    """Combine QBER + CHSH into final verdict. Both must pass when Bell is on. O(1).

    QBER tier passes only when bb84_verdict is Secure (strict go/no-go). Low/Medium/High
    Risk and Compromised all fail the QBER tier but keep their distinct label in qber_status.

    Returns (qber_status, bell_status, final_verdict, reasons).
    """
    qber_ok = bb84_verdict == SecurityVerdict.SECURE.value
    qber_status = (
        "QBER OK (Secure)" if qber_ok else f"QBER fail ({bb84_verdict})"
    )

    if not bell_enabled or chsh_value is None:
        bell_status = "Bell-test disabled"
        if qber_ok:
            return qber_status, bell_status, "Secure", []
        return qber_status, bell_status, "Compromised", ["QBER"]

    bell_status = bell_status_from_s(chsh_value)
    bell_ok = bell_status == _BELL_SECURE_STATUS

    reasons: List[str] = []
    if not qber_ok:
        reasons.append("QBER")
    if not bell_ok:
        reasons.append("CHSH")

    if qber_ok and bell_ok:
        return qber_status, bell_status, "Secure", []
    return qber_status, bell_status, "Compromised", reasons


def run_two_tier_trial(
    n_qubits: int,
    attack: AttackType = AttackType.NO_EVE,
    fraction: float = 0.0,
    noise_probability: Union[float, NoiseConfig] = 0.0,
    threshold: float = DEFAULT_QBER_THRESHOLD,
    rng: random.Random | None = None,
    *,
    bell_config: Optional[BellConfig] = None,
    eve_intercept_bell: Optional[bool] = None,
    include_timeline: bool = False,
) -> TwoTierResult:
    """BB84 via existing run_trial + optional Bell/CHSH rounds.

    - bell_config.enabled False → identical BB84 behavior; CHSH fields marked disabled.
    - eve_intercept_bell defaults to True when attack != NO_EVE (Eve also touches Bell rounds).
    """
    rng = rng or random.Random()
    cfg = bell_config or BellConfig(enabled=False)

    # --- Tier 1: existing BB84 (unchanged implementation) ---
    bb84 = run_trial(
        n_qubits=n_qubits,
        attack=attack,
        fraction=fraction,
        noise_probability=noise_probability,
        threshold=threshold,
        rng=rng,
        include_timeline=include_timeline,
    )

    if not cfg.enabled:
        q_status, b_status, final, reasons = combine_two_tier_verdict(
            bb84.verdict, None, bell_enabled=False
        )
        return TwoTierResult(
            qber=bb84.qber,
            chsh_value=None,
            bell_status=b_status,
            qber_status=q_status,
            final_verdict=final,
            bell_fraction_used=0.0,
            reasons=reasons,
            enabled=False,
            bb84=bb84,
        )

    # --- Tier 2: Bell / CHSH (separate module) ---
    n_bell = allocate_bell_rounds(n_qubits, cfg)
    if eve_intercept_bell is None:
        eve_intercept_bell = attack is not AttackType.NO_EVE

    bell_rounds = generate_bell_rounds(
        n_bell, rng=rng, eve_intercept=bool(eve_intercept_bell)
    )
    chsh = compute_chsh(bell_rounds, eve_on_bell=bool(eve_intercept_bell))

    q_status, b_status, final, reasons = combine_two_tier_verdict(
        bb84.verdict, chsh.chsh_value, bell_enabled=True
    )

    return TwoTierResult(
        qber=bb84.qber,
        chsh_value=chsh.chsh_value,
        bell_status=b_status,
        qber_status=q_status,
        final_verdict=final,
        bell_fraction_used=cfg.bell_fraction,
        reasons=reasons,
        enabled=True,
        bb84=bb84,
        chsh_correlations=chsh.correlations,
    )
