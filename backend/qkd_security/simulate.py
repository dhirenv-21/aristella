"""Classical BB84 prepare → attack → noise → Bob → sift with timelines/events."""

from __future__ import annotations

import math
import random
from dataclasses import replace
from typing import List, Literal, Optional, Sequence, Tuple, Union

from .attacks import apply_attack
from .ancilla_attack import (
    DEFAULT_ANCILLA_CRX_ANGLE,
    DEFAULT_BASIS_DELTA_THRESHOLD,
    ancilla_entangle_events,
    compute_basis_qbers,
    detect_entanglement_probe_breach,
    mark_ancilla_attacked,
)
from .models import (
    AncillaTrialResult,
    AttackType,
    NoiseConfig,
    Photon,
    PhotonJourney,
    SecurityResult,
    SimEvent,
)
from .noise import apply_noise
from .quantum_backend import build_ancilla_trial_circuit, run_batch_ancilla
from .security import DEFAULT_QBER_THRESHOLD, analyze_security


def prepare_photons(n: int, rng: random.Random) -> Tuple[List[int], List[str], List[Photon]]:
    """Alice: random bits + bases → photons with IDs/metadata. O(n)."""
    bits = [rng.randint(0, 1) for _ in range(n)]
    bases = [rng.choice(("Z", "X")) for _ in range(n)]
    photons = [
        Photon(
            bit=b,
            basis=bas,
            photon_id=i,
            alice_bit=b,
            alice_basis=bas,
        )
        for i, (b, bas) in enumerate(zip(bits, bases))
    ]
    return bits, bases, photons


def bob_measure(
    photons: Sequence[Photon], rng: random.Random
) -> Tuple[List[Photon], List[SimEvent]]:
    """Bob measures non-lost photons; updates photon metadata in place copies. O(n)."""
    out: List[Photon] = []
    dark_or_miss = 0
    for p in photons:
        if p.lost or not p.detected:
            dark_or_miss += 1
            out.append(replace(p, bob_bit=None, bob_basis=None, detected=False))
            continue
        basis = rng.choice(("Z", "X"))
        if basis == p.basis:
            bit = p.bit
        else:
            bit = rng.randint(0, 1)
        out.append(replace(p, bob_bit=bit, bob_basis=basis, detected=True))
    events = [
        SimEvent(
            "bob",
            "measurement_complete",
            f"Bob measured {len(out) - dark_or_miss}/{len(out)} detections.",
            details={"missed": dark_or_miss},
        )
    ]
    return out, events


def sift_with_photons(
    photons: Sequence[Photon],
) -> Tuple[List[int], List[int], List[Photon], List[SimEvent]]:
    """Sift on Alice vs Bob bases; annotate photons. O(n)."""
    kept_a: List[int] = []
    kept_b: List[int] = []
    out: List[Photon] = []
    for p in photons:
        if (
            not p.detected
            or p.lost
            or p.bob_bit is None
            or p.bob_basis is None
            or p.alice_basis is None
            or p.alice_bit is None
        ):
            out.append(replace(p, sifted=False))
            continue
        if p.alice_basis == p.bob_basis:
            mismatch = p.alice_bit != p.bob_bit
            kept_a.append(p.alice_bit)
            kept_b.append(p.bob_bit)
            out.append(replace(p, sifted=True, mismatch=mismatch))
        else:
            out.append(replace(p, sifted=False))
    events = [
        SimEvent(
            "bob",
            "sifting_complete",
            f"Sifted {len(kept_a)} bits from {len(photons)} sent.",
            details={"sifted": len(kept_a)},
        )
    ]
    return kept_a, kept_b, out, events


def build_timelines(photons: Sequence[Photon]) -> List[PhotonJourney]:
    """Build Alice→Eve→Noise→Bob→Final journey for each photon. O(n)."""
    journeys: List[PhotonJourney] = []
    for p in photons:
        journeys.append(
            PhotonJourney(
                photon_id=p.photon_id,
                alice={"bit": p.alice_bit, "basis": p.alice_basis},
                eve={
                    "attacked": p.attacked,
                    "attack_name": p.attack_name,
                    "eve_basis": p.eve_basis,
                    "eve_measured_bit": p.eve_measured_bit,
                    "photon_changed": p.photon_changed,
                    "is_multi_photon": p.is_multi_photon,
                },
                noise={
                    "lost": p.lost,
                    "noise_applied": p.noise_applied,
                    "noise_kinds": list(p.noise_kinds),
                },
                bob={
                    "bit": p.bob_bit,
                    "basis": p.bob_basis,
                    "detected": p.detected,
                },
                final={
                    "sifted": p.sifted,
                    "mismatch": p.mismatch,
                    "flying_bit": p.bit,
                    "flying_basis": p.basis,
                },
            )
        )
    return journeys


def run_trial(
    n_qubits: int,
    attack: AttackType = AttackType.NO_EVE,
    fraction: float = 0.0,
    noise_probability: Union[float, NoiseConfig] = 0.0,
    threshold: float = DEFAULT_QBER_THRESHOLD,
    rng: random.Random | None = None,
    include_timeline: bool = True,
    engine: Literal["fast", "quantum"] = "fast",
) -> SecurityResult:
    """One full BB84 security trial with logs/metrics. O(n).

    engine=\"fast\": classical attack shortcuts (default).
    engine=\"quantum\": Qiskit Aer for attacks that have a quantum implementation.
    """
    rng = rng or random.Random()
    events: List[SimEvent] = []

    alice_bits, alice_bases, photons = prepare_photons(n_qubits, rng)
    events.append(
        SimEvent(
            "alice",
            "prepared",
            f"Alice prepared {n_qubits} photons.",
            details={"n": n_qubits},
        )
    )

    photons, eve_events = apply_attack(
        photons, attack, fraction=fraction, rng=rng, engine=engine
    )
    events.extend(eve_events)

    photons, noise_events = apply_noise(photons, noise_probability, rng=rng)
    events.extend(noise_events)

    photons, bob_events = bob_measure(photons, rng)
    events.extend(bob_events)

    sifted_a, sifted_b, photons, sift_events = sift_with_photons(photons)
    events.extend(sift_events)

    attacked_n = sum(1 for p in photons if p.attacked)
    noise_n = sum(1 for p in photons if p.noise_applied)
    lost_n = sum(1 for p in photons if p.lost and not p.detected)

    timeline = build_timelines(photons) if include_timeline else []

    return analyze_security(
        sifted_a,
        sifted_b,
        threshold=threshold,
        total_photons_sent=n_qubits,
        lost_photons=lost_n,
        attacked_photons=attacked_n,
        noise_touched=noise_n,
        attack_type=attack,
        attack_fraction=fraction,
        event_log=events,
        photon_timeline=timeline,
    )


def run_ancilla_trial(
    n_qubits: int,
    threshold: float = DEFAULT_QBER_THRESHOLD,
    rng: random.Random | None = None,
    *,
    crx_angle: float = DEFAULT_ANCILLA_CRX_ANGLE,
    delta_threshold: float = DEFAULT_BASIS_DELTA_THRESHOLD,
    noise_probability: Union[float, NoiseConfig] = 0.0,
    include_timeline: bool = False,
) -> AncillaTrialResult:
    """Quantum-only ancilla entanglement trial (use instead of apply_attack for this mode).

    Pipeline: Alice prepare -> CRX entangle (Aer) -> Bob measure q0 -> Eve ancilla
    measure q1 -> sift -> basis-split QBER + entanglement probe detection.
    """
    if not 0.0 <= crx_angle <= math.pi:
        raise ValueError("crx_angle must be in [0, pi]")
    rng = rng or random.Random()
    events: List[SimEvent] = []

    _bits, _bases, photons = prepare_photons(n_qubits, rng)
    events.append(
        SimEvent("alice", "prepared", f"Alice prepared {n_qubits} photons.", details={"n": n_qubits})
    )

    photons = mark_ancilla_attacked(photons)
    events.extend(ancilla_entangle_events(n_qubits, crx_angle))

    photons, noise_events = apply_noise(photons, noise_probability, rng=rng)
    events.extend(noise_events)

    # Build batched 2-qubit circuits (real Qiskit path).
    bob_bases = [rng.choice(("Z", "X")) for _ in photons]
    circuits = [
        build_ancilla_trial_circuit(
            p.alice_bit if p.alice_bit is not None else p.bit,
            p.alice_basis if p.alice_basis is not None else p.basis,
            bb,
            crx_angle,
        )
        for p, bb in zip(photons, bob_bases)
        if p.detected and not p.lost
    ]
    active_indices = [i for i, p in enumerate(photons) if p.detected and not p.lost]
    batch_seed = rng.randint(0, 2**31 - 1)
    pairs = run_batch_ancilla(circuits, shots=1, seed=batch_seed) if circuits else []

    out: List[Photon] = []
    pair_iter = iter(pairs)
    ancilla_learned = 0
    for i, p in enumerate(photons):
        if p.lost or not p.detected:
            out.append(replace(p, bob_bit=None, bob_basis=None, detected=False))
            continue
        bob_bit, ancilla_bit = next(pair_iter)
        ancilla_learned += 1
        out.append(
            replace(
                p,
                bob_bit=bob_bit,
                bob_basis=bob_bases[i],
                eve_measured_bit=ancilla_bit,
                detected=True,
            )
        )

    events.append(
        SimEvent(
            "bob",
            "measurement_complete",
            f"Bob measured {len(active_indices)}/{len(photons)} via ancilla quantum path.",
            details={"quantum": True},
        )
    )
    events.append(
        SimEvent(
            "eve",
            "ancilla_measured",
            f"Eve measured ancilla on {ancilla_learned} photons (post-intercept, in-circuit).",
            details={"ancilla_bits": ancilla_learned},
        )
    )

    sifted_a, sifted_b, out, sift_events = sift_with_photons(out)
    events.extend(sift_events)

    qber_rect, qber_diag, n_rect, n_diag = compute_basis_qbers(out)
    delta = abs(qber_rect - qber_diag)
    breach, breach_reason = detect_entanglement_probe_breach(delta, delta_threshold)

    timeline = build_timelines(out) if include_timeline else []
    security = analyze_security(
        sifted_a,
        sifted_b,
        threshold=threshold,
        total_photons_sent=n_qubits,
        lost_photons=sum(1 for p in out if p.lost and not p.detected),
        attacked_photons=n_qubits,
        noise_touched=sum(1 for p in out if p.noise_applied),
        attack_type=AttackType.ANCILLA_ENTANGLE,
        attack_fraction=1.0,
        event_log=events,
        photon_timeline=timeline,
    )
    security.statistics = {
        **security.statistics,
        "qber_rect": qber_rect,
        "qber_diag": qber_diag,
        "basis_qber_delta": delta,
        "entanglement_probe_breach": breach,
    }

    if breach:
        events.append(
            SimEvent(
                "security",
                "entanglement_probe_breach",
                breach_reason,
                details={"delta": delta, "qber_rect": qber_rect, "qber_diag": qber_diag},
            )
        )

    return AncillaTrialResult(
        security=security,
        qber_rect=qber_rect,
        qber_diag=qber_diag,
        basis_qber_delta=delta,
        entanglement_probe_breach=breach,
        breach_reason=breach_reason,
        ancilla_bits_learned=ancilla_learned,
        sifted_rect=n_rect,
        sifted_diag=n_diag,
    )


# Backwards-compatible aliases used by older call sites / docs
def sift(
    alice_bits: Sequence[int],
    alice_bases: Sequence[str],
    bob_bits: Sequence[int],
    bob_bases: Sequence[str],
) -> Tuple[List[int], List[int]]:
    """Legacy sift on parallel arrays. O(n)."""
    kept_a: List[int] = []
    kept_b: List[int] = []
    for ab, a_bas, bb, b_bas in zip(alice_bits, alice_bases, bob_bits, bob_bases):
        if a_bas == b_bas:
            kept_a.append(ab)
            kept_b.append(bb)
    return kept_a, kept_b
