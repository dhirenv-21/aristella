"""Attack-engine service layer.

Thin wrapper around the vendored `qkd_security` package (Member 2's engine):
eleven eavesdropping strategies, quantum-backed where it matters
(intercept-resend, fractional, MITM, Breidbart, ancilla entanglement all run
real Qiskit Aer circuits, not just probability shortcuts), plus the adaptive
Eve-vs-detector duel and the Bell/CHSH two-tier layer.

This coexists with `app/quantum/attacks.py` and `bb84.py` on purpose rather
than replacing them: those power the existing Laboratory/automatic modes'
event-timeline UI, which this integration was asked not to disturb. This
module is the richer, research-grade attack surface, exposed through its own
additive endpoints.
"""

from __future__ import annotations

import random
from dataclasses import asdict
from typing import Any

from qkd_security import (
    AttackType,
    BellConfig,
    NoiseConfig,
    run_ancilla_trial,
    run_adaptive_comparison,
    run_trial,
    run_two_tier_trial,
)

from .attack_registry import registry as _attack_registry


class SecurityEngineError(Exception):
    def __init__(self, message: str, code: str = "security_engine_error") -> None:
        super().__init__(message)
        self.message = message
        self.code = code


def attack_catalogue() -> list[dict[str, Any]]:
    """Security-lab attack picker — derived from the canonical registry."""
    rows: list[dict[str, Any]] = []
    for item in _attack_registry.to_api_catalogue():
        row: dict[str, Any] = {
            "value": item["id"],
            "label": item["label"],
            "needs_fraction": item["needs_fraction"],
            "quantum": item["quantum"],
        }
        if item["id"] == "ancilla_entangle":
            row["route"] = "ancilla"
        rows.append(row)
    return rows


def _event_dicts(events) -> list[dict[str, Any]]:
    return [
        {"stage": e.stage, "type": e.event_type, "message": e.message, "details": e.details}
        for e in events
    ]


def run_security_trial(
    n_qubits: int,
    attack: str,
    *,
    engine: str = "fast",
    fraction: float = 0.0,
    noise: dict[str, float] | None = None,
    threshold: float = 0.11,
    seed: int | None = None,
    include_timeline: bool = False,
) -> dict[str, Any]:
    """The main entry point: Alice prepare -> Eve attack -> channel noise ->
    Bob measure -> sift -> QBER + verdict, for any attack except the two
    special-cased ones below."""
    try:
        attack_type = AttackType(attack)
    except ValueError as exc:
        raise SecurityEngineError(f"Unknown attack '{attack}'.", "unknown_attack") from exc

    if attack_type is AttackType.ANCILLA_ENTANGLE:
        raise SecurityEngineError(
            "Ancilla entanglement is a separate mode -- call the ancilla endpoint instead.",
            "wrong_route",
        )

    rng = random.Random(seed) if seed is not None else random.Random()
    try:
        result = run_trial(
            n_qubits,
            attack=attack_type,
            fraction=fraction,
            noise_probability=NoiseConfig(**(noise or {})),
            threshold=threshold,
            rng=rng,
            include_timeline=include_timeline,
            engine=engine,
        )
    except (ValueError, NotImplementedError) as exc:
        raise SecurityEngineError(str(exc), "trial_failed") from exc

    return {
        "attack": attack_type.value,
        "engine": engine,
        "qber": result.qber,
        "verdict": result.verdict,
        "security_score": result.security_score,
        "key_rate_estimate": result.key_rate_estimate,
        "total_photons_sent": result.total_photons_sent,
        "sifted_photons": result.sifted_photons,
        "error_count": result.error_count,
        "attacked_photons": result.attacked_photons,
        "attack_percentage": result.attack_percentage,
        "noise_percentage": result.noise_percentage,
        "detected_attack": result.detected_attack,
        "detection_confidence": result.detection_confidence,
        "explanation": result.explanation,
        "recommendations": result.recommendations,
        "events": _event_dicts(result.event_log),
        "photon_timeline": [asdict(pj) for pj in result.photon_timeline] if include_timeline else [],
    }


def run_ancilla(n_qubits: int, *, seed: int | None = None) -> dict[str, Any]:
    rng = random.Random(seed) if seed is not None else random.Random()
    try:
        result = run_ancilla_trial(n_qubits, rng=rng)
    except ValueError as exc:
        raise SecurityEngineError(str(exc), "trial_failed") from exc

    return {
        "attack": "ancilla_entangle",
        "engine": "quantum",
        "qber": result.security.qber,
        "verdict": result.security.verdict,
        "qber_rect": result.qber_rect,
        "qber_diag": result.qber_diag,
        "basis_qber_delta": result.basis_qber_delta,
        "entanglement_probe_breach": result.entanglement_probe_breach,
        "security": {
            "security_score": result.security.security_score,
            "recommendations": result.security.recommendations,
            "explanation": result.security.explanation,
        },
    }


def run_adaptive(
    *,
    p_init: float = 0.10,
    step: float = 0.02,
    n_trials_per_p: int = 12,
    max_iters: int = 20,
    n_qubits: int = 1500,
    seed: int = 42,
) -> dict[str, Any]:
    cmp = run_adaptive_comparison(
        p_init=p_init,
        step=step,
        n_trials_per_p=n_trials_per_p,
        max_iters=max_iters,
        n_qubits=n_qubits,
        seed=seed,
    )
    return {
        "p_star_static": cmp.p_star_static,
        "p_star_wilson": cmp.p_star_wilson,
        "verdict": cmp.verdict,
        "convergence_static": cmp.convergence_static,
    }


def run_two_tier(
    n_qubits: int,
    *,
    attack: str = "no_eve",
    bell_enabled: bool = False,
    bell_fraction: float = 0.1,
    seed: int | None = None,
) -> dict[str, Any]:
    try:
        attack_type = AttackType(attack)
    except ValueError as exc:
        raise SecurityEngineError(f"Unknown attack '{attack}'.", "unknown_attack") from exc

    rng = random.Random(seed) if seed is not None else random.Random()
    result = run_two_tier_trial(
        n_qubits,
        attack=attack_type,
        bell_config=BellConfig(enabled=bell_enabled, bell_fraction=bell_fraction),
        rng=rng,
    )
    return {
        "qber": result.qber,
        "chsh_value": result.chsh_value,
        "final_verdict": result.final_verdict,
    }
