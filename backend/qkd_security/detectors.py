"""Compromise detectors with a shared detect(qber_or_samples) -> bool interface."""

from __future__ import annotations

import math
from typing import List, Optional, Sequence, Union

from .security import DEFAULT_QBER_THRESHOLD

SampleLike = Union[float, Sequence[int], Sequence[Sequence[int]]]


def _as_qber_and_errors(
    qber_or_samples: SampleLike,
) -> tuple[float, Optional[List[int]]]:
    """Normalize detector input to (qber, optional per-bit error flags 0/1). O(m)."""
    if isinstance(qber_or_samples, float):
        return float(qber_or_samples), None
    if isinstance(qber_or_samples, int):
        return float(qber_or_samples), None

    seq = list(qber_or_samples)
    if not seq:
        return 0.0, []

    # Pair of bit strings: (alice_bits, bob_bits)
    if len(seq) == 2 and isinstance(seq[0], (list, tuple)) and isinstance(seq[1], (list, tuple)):
        alice, bob = list(seq[0]), list(seq[1])
        if len(alice) != len(bob):
            raise ValueError("alice/bob sample lengths must match")
        errors = [0 if a == b else 1 for a, b in zip(alice, bob)]
        qber = sum(errors) / len(errors) if errors else 0.0
        return qber, errors

    # Flat 0/1 error indicators (or bits compared to zeros — treat as error flags)
    errors = [int(x) for x in seq]
    qber = sum(errors) / len(errors) if errors else 0.0
    return qber, errors


def wilson_interval(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    """Wilson score CI for binomial proportion. O(1). Returns (lower, upper)."""
    if n <= 0:
        return 0.0, 0.0
    p = k / n
    z2 = z * z
    denom = 1.0 + z2 / n
    center = (p + z2 / (2.0 * n)) / denom
    margin = (z / denom) * math.sqrt((p * (1.0 - p) + z2 / (4.0 * n)) / n)
    return max(0.0, center - margin), min(1.0, center + margin)


def static_threshold_detector(
    qber_or_samples: SampleLike,
    threshold: float = DEFAULT_QBER_THRESHOLD,
) -> bool:
    """Existing fixed-QBER rule: flag if point-estimate QBER >= threshold. O(m)."""
    qber, _ = _as_qber_and_errors(qber_or_samples)
    return qber >= threshold


def windowed_wilson_detector(
    qber_or_samples: SampleLike,
    threshold: float = DEFAULT_QBER_THRESHOLD,
    block_size: int = 250,
    z: float = 1.96,
    variance_ratio_limit: float = 3.0,
    baseline_qber: float = 0.02,
    early_warn_factor: float = 0.85,
) -> bool:
    """Windowed Wilson + rolling-block anomaly detector. O(m).

    Flags compromised when:
      1) Wilson lower bound on overall QBER exceeds `threshold` (confident breach), OR
      2) Point estimate exceeds early-warn level `early_warn_factor * threshold`
         (more sensitive than static-only), OR
      3) Rolling block-QBER variance / trend deviate from a no-Eve baseline.
    """
    qber, errors = _as_qber_and_errors(qber_or_samples)

    # Float-only fallback: still apply early-warn + threshold (no windows possible).
    if errors is None:
        return qber >= early_warn_factor * threshold

    n = len(errors)
    if n == 0:
        return False

    k = sum(errors)
    lower, _upper = wilson_interval(k, n, z=z)
    if lower > threshold:
        return True
    if qber >= early_warn_factor * threshold:
        return True

    # Rolling block QBERs
    if n < block_size:
        blocks = [qber]
    else:
        blocks = []
        for i in range(0, n - block_size + 1, block_size):
            chunk = errors[i : i + block_size]
            blocks.append(sum(chunk) / len(chunk))

    if len(blocks) >= 2:
        mean_b = sum(blocks) / len(blocks)
        var_b = sum((x - mean_b) ** 2 for x in blocks) / (len(blocks) - 1)
        p0 = max(1e-6, min(0.5, baseline_qber))
        baseline_var = p0 * (1.0 - p0) / float(block_size)
        if var_b > variance_ratio_limit * baseline_var:
            return True
        # Trend: rising block QBER suggests adaptive / non-stationary Eve
        if blocks[-1] - blocks[0] > max(0.03, 0.5 * threshold):
            return True

    return False
