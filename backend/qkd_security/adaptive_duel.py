"""Adaptive Eve search vs static / Wilson defenders (meta-attack mode: adaptive).

Reuses fractional_intercept via AttackType.FRACTIONAL — does not reimplement Eve.
Does not alter no_eve / intercept_resend / fractional photon-level behavior.
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field
from typing import Callable, List, Optional, Sequence, Tuple, Union

from .attacks import apply_attack
from .models import AttackType, NoiseConfig
from .noise import apply_noise
from .detectors import static_threshold_detector, windowed_wilson_detector
from .security import DEFAULT_QBER_THRESHOLD
from .simulate import bob_measure, prepare_photons, sift_with_photons

DetectorFn = Callable[..., bool]
HistoryEntry = Tuple[int, float, float]  # (iteration, p, detection_rate)


@dataclass
class AdaptiveSearchResult:
    """Outcome of one adaptive_eve_search run."""

    history: List[HistoryEntry] = field(default_factory=list)
    p_star: float = 0.0
    converged: bool = False
    iterations: int = 0


@dataclass
class AdaptiveComparisonResult:
    """Fair comparison of Eve vs two detectors (frontend-friendly plain data)."""

    convergence_static: List[HistoryEntry]
    convergence_wilson: List[HistoryEntry]
    p_star_static: float
    p_star_wilson: float
    security_score: float
    verdict: str


def _fractional_trial_errors(
    n_qubits: int,
    p: float,
    noise: Union[float, NoiseConfig],
    rng: random.Random,
) -> List[int]:
    """One BB84 trial using existing FRACTIONAL attack; return sifted error flags. O(n)."""
    _bits, _bases, photons = prepare_photons(n_qubits, rng)
    photons, _ = apply_attack(photons, AttackType.FRACTIONAL, fraction=p, rng=rng)
    photons, _ = apply_noise(photons, noise, rng=rng)
    photons, _ = bob_measure(photons, rng)
    sifted_a, sifted_b, _photons, _ = sift_with_photons(photons)
    if not sifted_a:
        return []
    return [0 if a == b else 1 for a, b in zip(sifted_a, sifted_b)]


def _detection_rate(
    detector_fn: DetectorFn,
    p: float,
    n_trials_per_p: int,
    n_qubits: int,
    noise: Union[float, NoiseConfig],
    rng: random.Random,
) -> float:
    """Fraction of trials flagged by detector_fn at interception probability p. O(T*n)."""
    flagged = 0
    for _ in range(n_trials_per_p):
        trial_rng = random.Random(rng.random())
        errors = _fractional_trial_errors(n_qubits, p, noise, trial_rng)
        if not errors:
            continue
        if detector_fn(errors):
            flagged += 1
    return flagged / n_trials_per_p if n_trials_per_p else 0.0


def adaptive_eve_search(
    detector_fn: DetectorFn,
    p_init: float = 0.10,
    step: float = 0.02,
    n_trials_per_p: int = 20,
    max_iters: int = 30,
    *,
    detection_tolerance: float = 0.20,
    n_qubits: int = 2000,
    noise: Union[float, NoiseConfig] = 0.0,
    converge_band: float = 0.02,
    converge_window: int = 4,
    seed: Optional[int] = None,
) -> AdaptiveSearchResult:
    """Climb/descend interception probability p against a detector. O(iters * T * n).

    If detection_rate > detection_tolerance: decrease p (Eve too visible).
    Else: increase p (Eve can push harder).
    Stops on oscillation within `converge_band` over `converge_window` iters, or max_iters.
    p* = final converged interception probability (max safe-ish p vs this detector).
    """
    if not 0.0 <= p_init <= 1.0:
        raise ValueError("p_init must be in [0, 1]")
    if step <= 0.0:
        raise ValueError("step must be > 0")

    rng = random.Random(seed)
    p = float(p_init)
    history: List[HistoryEntry] = []
    recent_p: List[float] = []
    converged = False

    for it in range(1, max_iters + 1):
        rate = _detection_rate(detector_fn, p, n_trials_per_p, n_qubits, noise, rng)
        history.append((it, p, rate))
        recent_p.append(p)
        if len(recent_p) > converge_window:
            recent_p.pop(0)

        if len(recent_p) == converge_window and (max(recent_p) - min(recent_p)) <= converge_band:
            converged = True
            break

        if rate > detection_tolerance:
            p = max(0.0, p - step)
        else:
            p = min(1.0, p + step)

    p_star = history[-1][1] if history else p_init
    return AdaptiveSearchResult(
        history=history,
        p_star=p_star,
        converged=converged,
        iterations=len(history),
    )


def run_adaptive_comparison(
    p_init: float = 0.10,
    step: float = 0.02,
    n_trials_per_p: int = 20,
    max_iters: int = 30,
    *,
    detection_tolerance: float = 0.20,
    n_qubits: int = 2000,
    noise: Union[float, NoiseConfig] = 0.0,
    threshold: float = DEFAULT_QBER_THRESHOLD,
    seed: int = 42,
) -> AdaptiveComparisonResult:
    """Run adaptive Eve once vs static detector and once vs Wilson detector. Fair settings."""

    def static_fn(samples: Sequence[int]) -> bool:
        return static_threshold_detector(samples, threshold=threshold)

    def wilson_fn(samples: Sequence[int]) -> bool:
        return windowed_wilson_detector(samples, threshold=threshold)

    static_res = adaptive_eve_search(
        static_fn,
        p_init=p_init,
        step=step,
        n_trials_per_p=n_trials_per_p,
        max_iters=max_iters,
        detection_tolerance=detection_tolerance,
        n_qubits=n_qubits,
        noise=noise,
        seed=seed,
    )
    wilson_res = adaptive_eve_search(
        wilson_fn,
        p_init=p_init,
        step=step,
        n_trials_per_p=n_trials_per_p,
        max_iters=max_iters,
        detection_tolerance=detection_tolerance,
        n_qubits=n_qubits,
        noise=noise,
        seed=seed,  # identical settings / comparable RNG schedule start
    )

    ps, pw = static_res.p_star, wilson_res.p_star
    if ps > 1e-12:
        security_score = (ps - pw) / ps
    else:
        security_score = 0.0

    verdict = (
        f"Improved detector reduces Eve's safe interception rate from "
        f"{100 * ps:.1f}% to {100 * pw:.1f}% "
        f"(relative reduction {100 * security_score:.1f}%)."
    )

    return AdaptiveComparisonResult(
        convergence_static=static_res.history,
        convergence_wilson=wilson_res.history,
        p_star_static=ps,
        p_star_wilson=pw,
        security_score=security_score,
        verdict=verdict,
    )
