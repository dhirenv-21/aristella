"""Multi-run / Monte Carlo security statistics. O(T * n)."""

from __future__ import annotations

import math
import random
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Union

from .models import AttackType, NoiseConfig, SecurityResult
from .security import DEFAULT_QBER_THRESHOLD
from .simulate import run_trial


def _mean(xs: List[float]) -> float:
    return sum(xs) / len(xs) if xs else 0.0


def _std(xs: List[float], mean: float) -> float:
    """Sample standard deviation. O(T)."""
    if len(xs) < 2:
        return 0.0
    var = sum((x - mean) ** 2 for x in xs) / (len(xs) - 1)
    return math.sqrt(var)


def _median(xs: List[float]) -> float:
    """Median via sort. O(T log T) — T is trials, typically small."""
    if not xs:
        return 0.0
    s = sorted(xs)
    mid = len(s) // 2
    if len(s) % 2:
        return s[mid]
    return 0.5 * (s[mid - 1] + s[mid])


def _confidence_interval(xs: List[float], mean: float, std: float, z: float = 1.96) -> tuple[float, float]:
    """Approx 95% CI for the mean using normal z. O(1)."""
    if len(xs) < 2:
        return mean, mean
    half = z * std / math.sqrt(len(xs))
    return mean - half, mean + half


@dataclass
class ExperimentStats:
    """Aggregated results over T independent trials."""

    trials: int
    mean_qber: float
    std_qber: float
    min_qber: float
    max_qber: float
    median_qber: float
    qber_ci95: tuple[float, float]
    mean_key_rate: float
    mean_security_score: float
    compromised_rate: float
    attack_success_probability: float  # fraction not Secure
    security_confidence: float  # 1 - attack_success_probability
    results: List[SecurityResult] = field(default_factory=list)
    summary: Dict[str, Any] = field(default_factory=dict)


def run_experiment(
    trials: int,
    n_qubits: int,
    attack: AttackType = AttackType.NO_EVE,
    fraction: float = 0.0,
    noise_probability: Union[float, NoiseConfig] = 0.0,
    threshold: float = DEFAULT_QBER_THRESHOLD,
    seed: int | None = None,
    include_timeline: bool = False,
) -> ExperimentStats:
    """Repeat run_trial `trials` times and aggregate. O(trials * n_qubits)."""
    if trials < 1:
        raise ValueError("trials must be >= 1")
    rng = random.Random(seed)
    results: List[SecurityResult] = []
    for _ in range(trials):
        trial_rng = random.Random(rng.random())
        results.append(
            run_trial(
                n_qubits=n_qubits,
                attack=attack,
                fraction=fraction,
                noise_probability=noise_probability,
                threshold=threshold,
                rng=trial_rng,
                include_timeline=include_timeline,
            )
        )

    qbers = [r.qber for r in results]
    rates = [r.key_rate_estimate for r in results]
    scores = [r.security_score for r in results]
    mean_q = _mean(qbers)
    std_q = _std(qbers, mean_q)
    ci = _confidence_interval(qbers, mean_q, std_q)

    compromised = sum(1 for r in results if r.verdict == "Compromised") / trials
    attack_success = sum(1 for r in results if r.verdict != "Secure") / trials
    security_confidence = 1.0 - attack_success

    summary = {
        "mean_qber": mean_q,
        "min_qber": min(qbers),
        "max_qber": max(qbers),
        "median_qber": _median(qbers),
        "std_qber": std_q,
        "qber_ci95": ci,
        "mean_key_rate": _mean(rates),
        "mean_security_score": _mean(scores),
        "compromised_rate": compromised,
        "attack_success_probability": attack_success,
        "security_confidence": security_confidence,
    }

    return ExperimentStats(
        trials=trials,
        mean_qber=mean_q,
        std_qber=std_q,
        min_qber=min(qbers),
        max_qber=max(qbers),
        median_qber=_median(qbers),
        qber_ci95=ci,
        mean_key_rate=_mean(rates),
        mean_security_score=_mean(scores),
        compromised_rate=compromised,
        attack_success_probability=attack_success,
        security_confidence=security_confidence,
        results=results,
        summary=summary,
    )


def monte_carlo_analysis(
    trials: int = 100,
    n_qubits: int = 2000,
    attack: AttackType = AttackType.NO_EVE,
    fraction: float = 0.0,
    noise_probability: Union[float, NoiseConfig] = 0.0,
    threshold: float = DEFAULT_QBER_THRESHOLD,
    seed: int | None = 42,
) -> Dict[str, Any]:
    """Monte Carlo security analysis convenience wrapper. O(T * n)."""
    stats = run_experiment(
        trials=trials,
        n_qubits=n_qubits,
        attack=attack,
        fraction=fraction,
        noise_probability=noise_probability,
        threshold=threshold,
        seed=seed,
        include_timeline=False,
    )
    return {
        "trials": stats.trials,
        "average_qber": stats.mean_qber,
        "average_key_rate": stats.mean_key_rate,
        "min_qber": stats.min_qber,
        "max_qber": stats.max_qber,
        "median_qber": stats.median_qber,
        "std_qber": stats.std_qber,
        "qber_ci95": stats.qber_ci95,
        "attack_success_probability": stats.attack_success_probability,
        "security_confidence": stats.security_confidence,
        "mean_security_score": stats.mean_security_score,
        "compromised_rate": stats.compromised_rate,
    }
