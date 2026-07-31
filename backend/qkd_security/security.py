"""Threshold detection, multi-level verdict, scoring, detection, recommendations."""

from __future__ import annotations

import math
from typing import List, Optional, Sequence

from .models import AttackType, SecurityResult, SecurityVerdict, SimEvent

DEFAULT_QBER_THRESHOLD = 0.11


def binary_entropy(q: float) -> float:
    """Binary Shannon entropy h(q) in bits. O(1)."""
    if q <= 0.0 or q >= 1.0:
        return 0.0
    return -q * math.log2(q) - (1.0 - q) * math.log2(1.0 - q)


def estimate_key_rate(qber: float) -> float:
    """Asymptotic lower bound: max(0, 1 - 2 h(Q)). O(1)."""
    if not 0.0 <= qber <= 1.0:
        raise ValueError("qber must be in [0, 1]")
    return max(0.0, 1.0 - 2.0 * binary_entropy(qber))


def compute_security_score(
    qber: float,
    attack_severity: float,
    noise_percentage: float,
    key_rate: float,
) -> float:
    """Overall score 0–100 from QBER, attack intensity, noise, key rate. O(1)."""
    score = 100.0
    score -= min(50.0, (qber / DEFAULT_QBER_THRESHOLD) * 40.0)
    score -= min(30.0, attack_severity * 30.0)
    score -= min(15.0, noise_percentage * 15.0)
    score += min(15.0, key_rate * 15.0)
    return round(max(0.0, min(100.0, score)), 2)


def multi_level_verdict(qber: float, security_score: float, threshold: float) -> SecurityVerdict:
    """Map QBER + score to a 5-level verdict. O(1)."""
    if qber >= threshold or security_score < 20.0:
        return SecurityVerdict.COMPROMISED
    if qber >= threshold * 0.75 or security_score < 40.0:
        return SecurityVerdict.HIGH_RISK
    if qber >= threshold * 0.45 or security_score < 60.0:
        return SecurityVerdict.MEDIUM_RISK
    if qber >= threshold * 0.20 or security_score < 80.0:
        return SecurityVerdict.LOW_RISK
    return SecurityVerdict.SECURE


def detect_attack_from_metrics(
    qber: float,
    attack_percentage: float,
    noise_percentage: float,
    lost_fraction: float = 0.0,
) -> tuple[str, float]:
    """Infer most likely attack from observed metrics (not the configured type). O(1).

    Returns (detected_attack_name, confidence in [0, 1]).
    """
    # Heuristic fingerprinting — simplified for demos / dashboards.
    if qber < 0.02 and attack_percentage < 0.05:
        return AttackType.NO_EVE.value, 0.9

    if qber < 0.05 and attack_percentage >= 0.1:
        # Low QBER but many tagged attacks → PNS-like
        return AttackType.PNS.value, 0.75

    if 0.18 <= qber <= 0.32 and attack_percentage > 0.8:
        return AttackType.INTERCEPT_RESEND.value, 0.85

    if 0.18 <= qber <= 0.32 and attack_percentage > 0.5:
        return AttackType.MITM.value, 0.7

    if 0.05 <= qber < 0.18 and 0.2 <= attack_percentage <= 0.7:
        return AttackType.FRACTIONAL.value, 0.65

    if qber >= 0.1 and attack_percentage >= 0.3 and qber < 0.2:
        return AttackType.BEAM_SPLITTING.value, 0.55

    if lost_fraction > 0.2 and qber > 0.08:
        return AttackType.TIME_SHIFT.value, 0.45

    if noise_percentage > 0.15 and qber > 0.05 and attack_percentage < 0.1:
        return "channel_noise", 0.6

    if attack_percentage > 0.4:
        return AttackType.ADAPTIVE_EVE.value, 0.5

    return AttackType.FRACTIONAL.value if attack_percentage > 0 else AttackType.NO_EVE.value, 0.4


def explain_verdict(
    verdict: SecurityVerdict,
    qber: float,
    threshold: float,
    key_rate: float,
    attack_percentage: float,
    detected_attack: str,
) -> str:
    """Human-readable reason for the verdict. O(1)."""
    return (
        f"Verdict={verdict.value} because QBER={qber:.4f} "
        f"(threshold={threshold:.4f}), key_rate~={key_rate:.4f}, "
        f"attacked~={100 * attack_percentage:.1f}% of photons, "
        f"inferred attack='{detected_attack}'."
    )


def security_recommendations(
    verdict: SecurityVerdict,
    qber: float,
    key_rate: float,
    noise_percentage: float,
    attack_percentage: float,
) -> List[str]:
    """Suggest operator actions from results. O(1)."""
    recs: List[str] = []
    if verdict is SecurityVerdict.COMPROMISED:
        recs.append("Abort key exchange - channel is not trustworthy.")
        recs.append("Re-run authentication and inspect physical / network path for Eve.")
    elif verdict is SecurityVerdict.HIGH_RISK:
        recs.append("Abort or strongly limit key usage until QBER drops.")
        recs.append("Increase privacy amplification; discard more sifted bits.")
    elif verdict is SecurityVerdict.MEDIUM_RISK:
        recs.append("Retry transmission with fresh qubits.")
        recs.append("Increase privacy amplification factor.")
    elif verdict is SecurityVerdict.LOW_RISK:
        recs.append("Proceed with caution; monitor QBER over the next blocks.")
        recs.append("Slightly increase privacy amplification.")
    else:
        recs.append("Channel looks healthy - proceed with normal post-processing.")

    if noise_percentage > 0.1:
        recs.append("Improve channel quality (reduce loss / detector noise).")
    if attack_percentage > 0.2:
        recs.append("Investigate eavesdropping indicators; consider shorter link segments.")
    if key_rate <= 0.0:
        recs.append("Estimated secure key rate is zero - do not distill a key.")
    return recs


def attack_severity(attack: AttackType, fraction: float, attack_percentage: float) -> float:
    """Map attack type + observed fraction to severity in [0, 1]. O(1)."""
    base = {
        AttackType.NO_EVE: 0.0,
        AttackType.PNS: 0.55,
        AttackType.BEAM_SPLITTING: 0.45,
        AttackType.FRACTIONAL: 0.35,
        AttackType.TIME_SHIFT: 0.5,
        AttackType.ADAPTIVE_EVE: 0.6,
        AttackType.DETECTOR_BLINDING: 0.85,
        AttackType.INTERCEPT_RESEND: 0.9,
        AttackType.MITM: 1.0,
    }.get(attack, 0.5)
    return max(0.0, min(1.0, 0.5 * base + 0.5 * max(fraction, attack_percentage)))


def detection_probability(qber: float, threshold: float, attack_percentage: float) -> float:
    """Rough probability that monitoring notices eavesdropping. O(1)."""
    q_term = min(1.0, qber / max(threshold, 1e-9))
    a_term = min(1.0, attack_percentage)
    return round(max(0.0, min(1.0, 0.7 * q_term + 0.3 * a_term)), 4)


def analyze_security(
    alice_bits: Sequence[int],
    bob_bits: Sequence[int],
    threshold: float = DEFAULT_QBER_THRESHOLD,
    *,
    total_photons_sent: int = 0,
    lost_photons: int = 0,
    attacked_photons: int = 0,
    noise_touched: int = 0,
    attack_type: AttackType = AttackType.NO_EVE,
    attack_fraction: float = 0.0,
    event_log: Optional[List[SimEvent]] = None,
    photon_timeline: Optional[list] = None,
) -> SecurityResult:
    """Full security analysis with score, multi-level verdict, detection, recs. O(m)."""
    if not 0.0 < threshold < 1.0:
        raise ValueError("threshold must be in (0, 1)")

    events = list(event_log or [])
    n_sift = len(alice_bits)
    if n_sift == 0:
        raise ValueError("cannot compute QBER on empty sifted key")

    # error count in one pass with QBER
    errors = sum(1 for a, b in zip(alice_bits, bob_bits) if a != b)
    qber = errors / n_sift
    key_rate = estimate_key_rate(qber)

    sent = total_photons_sent or n_sift
    attack_pct = attacked_photons / sent if sent else 0.0
    noise_pct = noise_touched / sent if sent else 0.0
    lost_frac = lost_photons / sent if sent else 0.0
    severity = attack_severity(attack_type, attack_fraction, attack_pct)
    score = compute_security_score(qber, severity, noise_pct, key_rate)
    verdict = multi_level_verdict(qber, score, threshold)
    detected, conf = detect_attack_from_metrics(qber, attack_pct, noise_pct, lost_frac)
    det_prob = detection_probability(qber, threshold, attack_pct)
    explanation = explain_verdict(verdict, qber, threshold, key_rate, attack_pct, detected)
    recs = security_recommendations(verdict, qber, key_rate, noise_pct, attack_pct)

    if verdict is not SecurityVerdict.SECURE:
        events.append(
            SimEvent(
                "security",
                "threshold_exceeded" if qber >= threshold * 0.2 else "risk_elevated",
                explanation,
                details={"qber": qber, "verdict": verdict.value, "score": score},
            )
        )
    if verdict is SecurityVerdict.COMPROMISED:
        events.append(
            SimEvent(
                "security",
                "security_compromised",
                "Session marked Compromised - abort key distillation.",
                details={"qber": qber, "threshold": threshold},
            )
        )

    return SecurityResult(
        qber=qber,
        threshold=threshold,
        verdict=verdict.value,
        key_rate_estimate=key_rate,
        total_photons_sent=sent,
        sifted_photons=n_sift,
        error_count=errors,
        lost_photons=lost_photons,
        attacked_photons=attacked_photons,
        attack_percentage=round(attack_pct, 6),
        noise_percentage=round(noise_pct, 6),
        attack_severity=round(severity, 6),
        detection_probability=det_prob,
        security_score=score,
        explanation=explanation,
        recommendations=recs,
        attack_type=attack_type.value,
        attack_fraction=attack_fraction,
        detected_attack=detected,
        detection_confidence=conf,
        event_log=events,
        photon_timeline=list(photon_timeline or []),
        statistics={
            "qber": qber,
            "errors": errors,
            "sifted": n_sift,
            "security_score": score,
        },
    )
