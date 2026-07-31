"""Entanglement-assisted ancilla attack (quantum-only, session-level).

Does not fit the standard (photons, fraction, rng) single-photon handler;
use simulate.run_ancilla_trial() instead of apply_attack().
"""

from __future__ import annotations

import random
from typing import List, Sequence, Tuple

from .models import Photon, SimEvent
from .qber import calculate_qber

# Partial entanglement strength (CRX angle). Tuned empirically so sifted
# QBER_rect ~ 0 and QBER_diag ~ 15-20% emerge from Aer statistics (not hardcoded).
DEFAULT_ANCILLA_CRX_ANGLE = 1.62

# Flag breach when |QBER_rect - QBER_diag| exceeds this threshold.
DEFAULT_BASIS_DELTA_THRESHOLD = 0.10


def basis_qber_delta(qber_rect: float, qber_diag: float) -> float:
    """|QBER_rect - QBER_diag|. O(1)."""
    return abs(qber_rect - qber_diag)


def detect_entanglement_probe_breach(
    delta: float,
    threshold: float = DEFAULT_BASIS_DELTA_THRESHOLD,
) -> Tuple[bool, str]:
    """Return (breach, reason) when basis QBER asymmetry is large. O(1)."""
    if delta > threshold:
        return (
            True,
            f"Entanglement Probe Breach: basis QBER delta={delta:.4f} > {threshold:.4f}",
        )
    return (
        False,
        f"No entanglement probe breach (delta={delta:.4f} <= {threshold:.4f})",
    )


def split_sifted_by_alice_basis(
    photons: Sequence[Photon],
) -> Tuple[List[int], List[int], List[int], List[int]]:
    """Return (alice_rect, bob_rect, alice_diag, bob_diag) for sifted photons. O(n)."""
    a_rect: List[int] = []
    b_rect: List[int] = []
    a_diag: List[int] = []
    b_diag: List[int] = []
    for p in photons:
        if not p.sifted or p.alice_bit is None or p.bob_bit is None or p.alice_basis is None:
            continue
        if p.alice_basis == "Z":
            a_rect.append(p.alice_bit)
            b_rect.append(p.bob_bit)
        else:
            a_diag.append(p.alice_bit)
            b_diag.append(p.bob_bit)
    return a_rect, b_rect, a_diag, b_diag


def compute_basis_qbers(photons: Sequence[Photon]) -> Tuple[float, float, int, int]:
    """Compute QBER on sifted rectilinear vs diagonal subsets. O(n)."""
    a_rect, b_rect, a_diag, b_diag = split_sifted_by_alice_basis(photons)
    qber_rect = calculate_qber(a_rect, b_rect) if a_rect else 0.0
    qber_diag = calculate_qber(a_diag, b_diag) if a_diag else 0.0
    return qber_rect, qber_diag, len(a_rect), len(a_diag)


def mark_ancilla_attacked(photons: List[Photon]) -> List[Photon]:
    """Tag photons as subjected to ancilla entanglement (metadata only). O(n)."""
    from dataclasses import replace

    out: List[Photon] = []
    for p in photons:
        out.append(
            replace(
                p,
                attacked=True,
                attack_name="ancilla_entangle",
                eve_basis="ancilla",
                noise_kinds=list(p.noise_kinds),
            )
        )
    return out


def ancilla_entangle_events(n: int, angle: float) -> List[SimEvent]:
    """Log Eve ancilla entanglement on the channel. O(1)."""
    return [
        SimEvent(
            "eve",
            "ancilla_entangle",
            f"Eve entangled ancilla on {n} photons (CRX angle={angle:.4f}).",
            details={"n": n, "crx_angle": angle, "engine": "quantum"},
        )
    ]
