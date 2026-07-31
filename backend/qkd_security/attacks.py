"""Eve attack models for BB84 (operate on Photon lists before Bob measures).

Engine modes (see apply_attack(..., engine=...)):
  - "fast" (default): classical closed-form shortcut (_measure_like_eve). For
    single-qubit BB84 prepare/measure this is statistically equivalent to a
    projective quantum measurement, but it is NOT Qiskit circuit execution.
  - "quantum": real QuantumCircuit + AerSimulator batched runs via
    quantum_backend (live-demo / judge-credibility path). Wired for
    intercept_resend, fractional_intercept, breidbart, and man_in_the_middle;
    other attacks fall back to the classical implementations and set
    SimEvent details["engine_fallback"]=True.
"""

from __future__ import annotations

import math
import random
from dataclasses import replace
from abc import ABC, abstractmethod
from typing import Callable, List, Literal, Optional, Tuple

from .models import AttackType, Photon, SimEvent


def _measure_like_eve(photon: Photon, eve_basis: str, rng: random.Random) -> int:
    """BB84 measure: correct if bases match, else random. O(1)."""
    if eve_basis == photon.basis:
        return photon.bit
    return rng.randint(0, 1)


def _tag_attack(
    photon: Photon,
    *,
    attack_name: str,
    eve_basis: Optional[str],
    eve_bit: Optional[int],
    new_bit: int,
    new_basis: str,
) -> Photon:
    """Attach Eve metadata and optionally replace the flying qubit. O(1)."""
    changed = (new_bit != photon.bit) or (new_basis != photon.basis)
    return replace(
        photon,
        bit=new_bit,
        basis=new_basis,
        attacked=True,
        attack_name=attack_name,
        eve_basis=eve_basis,
        eve_measured_bit=eve_bit,
        photon_changed=changed or photon.photon_changed,
        noise_kinds=list(photon.noise_kinds),
    )


def _passthrough(photon: Photon) -> Photon:
    """Shallow clone preserving lists. O(1)."""
    return replace(photon, noise_kinds=list(photon.noise_kinds))


def no_eve(photons: List[Photon]) -> Tuple[List[Photon], List[SimEvent]]:
    """Forward qubits unchanged. O(n)."""
    out = [_passthrough(p) for p in photons]
    events = [
        SimEvent("eve", "no_eve", "Channel honest: Eve did not interact.", details={"n": len(out)})
    ]
    return out, events


def _intercept_one(photon: Photon, rng: random.Random, name: str = "intercept_resend") -> Photon:
    """Measure one qubit in a random basis and resend. O(1)."""
    eve_basis = rng.choice(("Z", "X"))
    measured = _measure_like_eve(photon, eve_basis, rng)
    return _tag_attack(
        photon,
        attack_name=name,
        eve_basis=eve_basis,
        eve_bit=measured,
        new_bit=measured,
        new_basis=eve_basis,
    )


def intercept_resend(
    photons: List[Photon], rng: random.Random | None = None
) -> Tuple[List[Photon], List[SimEvent]]:
    """Eve attacks every qubit (classic IR). Expected sifted QBER ≈ 25%. O(n)."""
    rng = rng or random.Random()
    out = [_intercept_one(p, rng) for p in photons]
    events = [
        SimEvent(
            "eve",
            "photon_intercepted",
            f"Intercept-resend on all {len(out)} photons.",
            details={"attacked": len(out)},
        )
    ]
    return out, events


def fractional_intercept(
    photons: List[Photon],
    fraction: float,
    rng: random.Random | None = None,
) -> Tuple[List[Photon], List[SimEvent]]:
    """Eve attacks each qubit independently with probability `fraction`. O(n)."""
    if not 0.0 <= fraction <= 1.0:
        raise ValueError("fraction must be in [0, 1]")
    rng = rng or random.Random()
    out: List[Photon] = []
    attacked = 0
    for p in photons:
        if rng.random() < fraction:
            out.append(_intercept_one(p, rng, name="fractional"))
            attacked += 1
        else:
            out.append(_passthrough(p))
    events = [
        SimEvent(
            "eve",
            "photon_intercepted",
            f"Fractional intercept: attacked {attacked}/{len(photons)} (f={fraction}).",
            details={"attacked": attacked, "fraction": fraction},
        )
    ]
    return out, events


def beam_splitting(
    photons: List[Photon],
    fraction: float = 0.5,
    rng: random.Random | None = None,
) -> Tuple[List[Photon], List[SimEvent]]:
    """Simplified beam-splitting: Eve taps a fraction; often learns without full disturb. O(n).

    Model: with prob `fraction`, Eve measures a copy. With 70% she forwards the
    original undisturbed; with 30% she resends her measurement (IR-like).
    """
    if not 0.0 <= fraction <= 1.0:
        raise ValueError("fraction must be in [0, 1]")
    rng = rng or random.Random()
    out: List[Photon] = []
    attacked = 0
    for p in photons:
        if rng.random() >= fraction:
            out.append(_passthrough(p))
            continue
        attacked += 1
        eve_basis = rng.choice(("Z", "X"))
        measured = _measure_like_eve(p, eve_basis, rng)
        if rng.random() < 0.70:
            # Mostly transparent tap
            tagged = _tag_attack(
                p,
                attack_name="beam_splitting",
                eve_basis=eve_basis,
                eve_bit=measured,
                new_bit=p.bit,
                new_basis=p.basis,
            )
            out.append(replace(tagged, photon_changed=False))
        else:
            out.append(
                _tag_attack(
                    p,
                    attack_name="beam_splitting",
                    eve_basis=eve_basis,
                    eve_bit=measured,
                    new_bit=measured,
                    new_basis=eve_basis,
                )
            )
    events = [
        SimEvent(
            "eve",
            "beam_splitting",
            f"Beam-splitting tap on {attacked} photons.",
            details={"attacked": attacked, "fraction": fraction},
        )
    ]
    return out, events


def photon_number_splitting(
    photons: List[Photon],
    multi_photon_rate: float = 0.2,
    rng: random.Random | None = None,
) -> Tuple[List[Photon], List[SimEvent]]:
    """Simplified PNS: Eve steals info from multi-photon pulses without disturbing. O(n).

    Photons tagged multi-photon with probability `multi_photon_rate`. Eve learns
    the bit (assumes she can pick Alice's basis on extras) and forwards unchanged.
    """
    if not 0.0 <= multi_photon_rate <= 1.0:
        raise ValueError("multi_photon_rate must be in [0, 1]")
    rng = rng or random.Random()
    out: List[Photon] = []
    stolen = 0
    for p in photons:
        if rng.random() < multi_photon_rate:
            stolen += 1
            tagged = replace(
                p,
                is_multi_photon=True,
                attacked=True,
                attack_name="photon_number_splitting",
                eve_basis=p.basis,
                eve_measured_bit=p.bit,
                photon_changed=False,
                noise_kinds=list(p.noise_kinds),
            )
            out.append(tagged)
        else:
            out.append(_passthrough(p))
    events = [
        SimEvent(
            "eve",
            "pns",
            f"PNS: stole information from {stolen} multi-photon pulses (QBER often stays low).",
            details={
                "stolen": stolen,
                "multi_photon_rate": multi_photon_rate,
                "stealth": True,
                "mechanism": "multi_photon_pulse",
            },
        )
    ]
    return out, events


def man_in_the_middle(
    photons: List[Photon], rng: random.Random | None = None
) -> Tuple[List[Photon], List[SimEvent]]:
    """MITM: Eve terminates Alice's qubits and re-originates toward Bob. O(n).

    Classical shortcut (statistically equivalent to measure-and-forge IR on all photons).
    """
    rng = rng or random.Random()
    out = [_intercept_one(p, rng, name="man_in_the_middle") for p in photons]
    events = [
        SimEvent(
            "eve",
            "mitm",
            f"Man-in-the-middle: Eve terminated and re-originated all {len(out)} qubits.",
            details={"attacked": len(out), "engine": "fast"},
        )
    ]
    return out, events


def man_in_the_middle_qiskit(
    photons: List[Photon], rng: random.Random | None = None
) -> Tuple[List[Photon], List[SimEvent]]:
    """MITM via 2-qubit Qiskit Aer: terminate q0, forge q1, verify resend in-circuit.

    Unlike intercept-resend (single-qubit measure), this explicitly models:
      - channel termination on Alice's qubit (q0 measured/destroyed)
      - fresh Eve-originated photon to Bob (classically controlled prep on q1)
      - resend verification (c1 must match intercept c0 on every photon)
    """
    from .quantum_backend import build_mitm_circuit, run_batch_mitm

    rng = rng or random.Random()
    eve_bases = [rng.choice(("Z", "X")) for _ in photons]
    circuits = [
        build_mitm_circuit(
            p.bit,
            p.basis,
            eb,
            verify_resend=True,
        )
        for p, eb in zip(photons, eve_bases)
    ]
    pairs = run_batch_mitm(circuits, shots=1)

    out: List[Photon] = []
    resend_verified = 0
    for p, eb, (intercept, verify) in zip(photons, eve_bases, pairs):
        if verify is not None and verify == intercept:
            resend_verified += 1
        out.append(
            _tag_attack(
                p,
                attack_name="man_in_the_middle_qiskit",
                eve_basis=eb,
                eve_bit=intercept,
                new_bit=intercept,
                new_basis=eb,
            )
        )

    events = [
        SimEvent(
            "eve",
            "mitm",
            f"Man-in-the-middle (Qiskit): terminated and re-originated all {len(out)} qubits.",
            details={
                "attacked": len(out),
                "engine": "quantum",
                "mitm_model": "2q_terminate_forge",
                "impersonates_bob": True,
                "impersonates_alice": True,
                "resend_verified": resend_verified,
                "resend_mismatches": len(out) - resend_verified,
            },
        )
    ]
    return out, events


def detector_blinding(
    photons: List[Photon],
    fraction: float = 1.0,
    rng: random.Random | None = None,
) -> Tuple[List[Photon], List[SimEvent]]:
    """Detector blinding: Eve learns Bob's click without disturbing the qubit. O(n).

    Real attacks use bright classical pulses to saturate Bob's detectors so Eve
    can control which click is registered while the quantum pulse itself is not
    disturbed in a way that raises sifted QBER. We model that as a hardware /
    detector side-channel: the flying qubit is forwarded unchanged
    (photon_changed=False) and Eve records alice_bit on blinded pulses — low
    sifted QBER, high hidden leakage.

    This is stealthy like photon_number_splitting (near-zero QBER) but the
    mechanism differs: PNS exploits multi-photon pulses; detector blinding exploits
    detector click control via bright-pulse blinding.

    The previous version replaced photons with random (bit, basis), which injected
    large artificial QBER (~40%+) like intercept-resend and did not reflect
    detector blinding's defining stealth property.
    """
    if not 0.0 <= fraction <= 1.0:
        raise ValueError("fraction must be in [0, 1]")
    rng = rng or random.Random()
    out: List[Photon] = []
    attacked = 0
    for p in photons:
        if rng.random() < fraction:
            attacked += 1
            out.append(
                replace(
                    p,
                    attacked=True,
                    attack_name="detector_blinding",
                    eve_basis=p.basis,
                    eve_measured_bit=p.bit,
                    photon_changed=False,
                    noise_kinds=list(p.noise_kinds),
                )
            )
        else:
            out.append(_passthrough(p))
    events = [
        SimEvent(
            "eve",
            "detector_blinding",
            f"Detector blinding: learned clicks on {attacked} photons "
            f"(qubit undisturbed / stealth).",
            details={
                "attacked": attacked,
                "fraction": fraction,
                "stealth": True,
                "mechanism": "detector_click_control",
                "information_leaked": attacked,
            },
        )
    ]
    return out, events


def time_shift_attack(
    photons: List[Photon],
    fraction: float = 0.5,
    rng: random.Random | None = None,
) -> Tuple[List[Photon], List[SimEvent]]:
    """Simplified time-shift: bias detection errors by shifting arrival window. O(n).

    Model: on attacked photons, Eve flips the bit with high probability (efficiency
    mismatch between bit-0 and bit-1 detectors).
    """
    if not 0.0 <= fraction <= 1.0:
        raise ValueError("fraction must be in [0, 1]")
    rng = rng or random.Random()
    out: List[Photon] = []
    attacked = 0
    for p in photons:
        if rng.random() < fraction:
            attacked += 1
            # Bias: prefer flipping to create asymmetric errors
            new_bit = 1 - p.bit if rng.random() < 0.8 else p.bit
            out.append(
                _tag_attack(
                    p,
                    attack_name="time_shift",
                    eve_basis=p.basis,
                    eve_bit=new_bit,
                    new_bit=new_bit,
                    new_basis=p.basis,
                )
            )
        else:
            out.append(_passthrough(p))
    events = [
        SimEvent(
            "eve",
            "time_shift",
            f"Time-shift attack biased {attacked} photons.",
            details={"attacked": attacked, "fraction": fraction},
        )
    ]
    return out, events


def adaptive_eve(
    photons: List[Photon],
    fraction: float = 0.2,
    rng: random.Random | None = None,
) -> Tuple[List[Photon], List[SimEvent]]:
    """Adaptive Eve: attack probability ramps up along the stream. O(n).

    Photon i is attacked with probability min(1, fraction + i/n).
    """
    rng = rng or random.Random()
    n = len(photons) or 1
    out: List[Photon] = []
    attacked = 0
    for i, p in enumerate(photons):
        p_attack = min(1.0, fraction + (i / n))
        if rng.random() < p_attack:
            attacked += 1
            out.append(_intercept_one(p, rng, name="adaptive_eve"))
        else:
            out.append(_passthrough(p))
    events = [
        SimEvent(
            "eve",
            "adaptive_eve",
            f"Adaptive Eve attacked {attacked}/{len(photons)} (ramp from f={fraction}).",
            details={"attacked": attacked, "base_fraction": fraction},
        )
    ]
    return out, events


# Breidbart mismatch readout: P(correct) = cos^2(22.5 deg) = cos^2(pi/8).
_BREIDBART_P_CORRECT = math.cos(math.pi / 8) ** 2


def _measure_breidbart_fast(photon: Photon, rng: random.Random) -> int:
    """Classical Breidbart measurement: wrong bit with prob sin^2(22.5 deg). O(1)."""
    if rng.random() < _BREIDBART_P_CORRECT:
        return photon.bit
    return 1 - photon.bit


def _breidbart_one(photon: Photon, rng: random.Random, name: str = "breidbart") -> Photon:
    """Measure in Breidbart basis; resend in Alice's original basis. O(1)."""
    measured = _measure_breidbart_fast(photon, rng)
    return _tag_attack(
        photon,
        attack_name=name,
        eve_basis="breidbart",
        eve_bit=measured,
        new_bit=measured,
        new_basis=photon.basis,  # resend in Alice basis (not Breidbart)
    )


def breidbart_attack(
    photons: List[Photon],
    fraction: float,
    rng: random.Random | None = None,
) -> Tuple[List[Photon], List[SimEvent]]:
    """Breidbart geometric attack on every photon. Expected sifted QBER ~ sin^2(22.5 deg) ~ 14.6%.

    Note: `fraction` is currently unused (vestigial). This attack always intercepts
    all photons (full attack), matching intercept_resend semantics. Passing e.g.
    fraction=0.3 has no effect until fractional Breidbart is implemented.
    """
    rng = rng or random.Random()
    out = [_breidbart_one(p, rng) for p in photons]
    events = [
        SimEvent(
            "eve",
            "photon_intercepted",
            f"Breidbart attack on all {len(out)} photons.",
            details={"attacked": len(out), "p_correct": _BREIDBART_P_CORRECT},
        )
    ]
    return out, events


def breidbart_attack_qiskit(
    photons: List[Photon],
    fraction: float,
    rng: random.Random | None = None,
) -> Tuple[List[Photon], List[SimEvent]]:
    """Breidbart attack via batched Qiskit Aer (Ry(-pi/4) measure). O(n) + one Aer job.

    Same semantics as breidbart_attack; resends in Alice's original basis.
    `fraction` is unused (vestigial) — full attack on all photons.
    """
    from .quantum_backend import build_breidbart_measure_circuit, prepare_qubit, run_batch

    rng = rng or random.Random()
    circuits = [
        build_breidbart_measure_circuit(prepare_qubit(p.bit, p.basis)) for p in photons
    ]
    measured_bits = run_batch(circuits, shots=1)

    out: List[Photon] = []
    for p, measured in zip(photons, measured_bits):
        out.append(
            _tag_attack(
                p,
                attack_name="breidbart_qiskit",
                eve_basis="breidbart",
                eve_bit=measured,
                new_bit=measured,
                new_basis=p.basis,
            )
        )
    events = [
        SimEvent(
            "eve",
            "photon_intercepted",
            f"Breidbart attack (Qiskit) on all {len(out)} photons.",
            details={
                "attacked": len(out),
                "engine": "quantum",
                "p_correct_theory": _BREIDBART_P_CORRECT,
            },
        )
    ]
    return out, events


def intercept_resend_qiskit(
    photons: List[Photon], rng: random.Random | None = None
) -> Tuple[List[Photon], List[SimEvent]]:
    """Intercept-resend via real batched Qiskit Aer measurement. O(n) + one Aer job.

    Same return shape as intercept_resend; Eve outcomes from run_batch(), not
    _measure_like_eve. attack_name tagged intercept_resend_qiskit.
    """
    from .quantum_backend import get_cached_measure_circuit, run_batch

    rng = rng or random.Random()
    eve_bases = [rng.choice(("Z", "X")) for _ in photons]
    circuits = [
        get_cached_measure_circuit(p.bit, p.basis, eb)
        for p, eb in zip(photons, eve_bases)
    ]
    measured_bits = run_batch(circuits, shots=1)

    out: List[Photon] = []
    for p, eb, measured in zip(photons, eve_bases, measured_bits):
        out.append(
            _tag_attack(
                p,
                attack_name="intercept_resend_qiskit",
                eve_basis=eb,
                eve_bit=measured,
                new_bit=measured,
                new_basis=eb,
            )
        )
    events = [
        SimEvent(
            "eve",
            "photon_intercepted",
            f"Intercept-resend (Qiskit) on all {len(out)} photons.",
            details={"attacked": len(out), "engine": "quantum"},
        )
    ]
    return out, events


def fractional_intercept_qiskit(
    photons: List[Photon],
    fraction: float,
    rng: random.Random | None = None,
) -> Tuple[List[Photon], List[SimEvent]]:
    """Fractional intercept via batched Qiskit Aer for attacked photons only. O(n).

    Unattacked photons use _passthrough. attack_name tagged fractional_qiskit.
    """
    from .quantum_backend import get_cached_measure_circuit, run_batch

    if not 0.0 <= fraction <= 1.0:
        raise ValueError("fraction must be in [0, 1]")
    rng = rng or random.Random()

    attack_indices: List[int] = []
    eve_bases: List[str] = []
    circuits = []
    for i, p in enumerate(photons):
        if rng.random() < fraction:
            attack_indices.append(i)
            eb = rng.choice(("Z", "X"))
            eve_bases.append(eb)
            circuits.append(get_cached_measure_circuit(p.bit, p.basis, eb))

    measured_bits = run_batch(circuits, shots=1) if circuits else []
    measured_by_index = {
        idx: (eb, m) for idx, eb, m in zip(attack_indices, eve_bases, measured_bits)
    }

    out: List[Photon] = []
    for i, p in enumerate(photons):
        if i in measured_by_index:
            eb, measured = measured_by_index[i]
            out.append(
                _tag_attack(
                    p,
                    attack_name="fractional_qiskit",
                    eve_basis=eb,
                    eve_bit=measured,
                    new_bit=measured,
                    new_basis=eb,
                )
            )
        else:
            out.append(_passthrough(p))

    events = [
        SimEvent(
            "eve",
            "photon_intercepted",
            f"Fractional intercept (Qiskit): attacked {len(attack_indices)}/{len(photons)} (f={fraction}).",
            details={
                "attacked": len(attack_indices),
                "fraction": fraction,
                "engine": "quantum",
            },
        )
    ]
    return out, events


def _with_engine_fallback(events: List[SimEvent]) -> List[SimEvent]:
    """Mark classical path used while engine='quantum' was requested. O(k)."""
    stamped: List[SimEvent] = []
    for ev in events:
        details = dict(ev.details or {})
        details["engine_fallback"] = True
        stamped.append(
            SimEvent(
                stage=ev.stage,
                event_type=ev.event_type,
                message=ev.message,
                photon_id=ev.photon_id,
                details=details,
            )
        )
    return stamped


ATTACK_REGISTRY: dict[
    AttackType,
    tuple[
        Callable[[List[Photon], float, random.Random], Tuple[List[Photon], List[SimEvent]]],
        Callable[[List[Photon], float, random.Random], Tuple[List[Photon], List[SimEvent]]] | None,
    ],
] = {
    AttackType.NO_EVE: (
        lambda photons, f, rng: no_eve(photons),
        None,
    ),
    AttackType.INTERCEPT_RESEND: (
        lambda photons, f, rng: intercept_resend(photons, rng=rng),
        lambda photons, f, rng: intercept_resend_qiskit(photons, rng=rng),
    ),
    AttackType.FRACTIONAL: (
        lambda photons, f, rng: fractional_intercept(photons, fraction=f, rng=rng),
        lambda photons, f, rng: fractional_intercept_qiskit(photons, fraction=f, rng=rng),
    ),
    AttackType.BEAM_SPLITTING: (
        lambda photons, f, rng: beam_splitting(photons, fraction=f or 0.5, rng=rng),
        None,
    ),
    AttackType.PNS: (
        lambda photons, f, rng: photon_number_splitting(photons, multi_photon_rate=f or 0.2, rng=rng),
        None,
    ),
    AttackType.MITM: (
        lambda photons, f, rng: man_in_the_middle(photons, rng=rng),
        lambda photons, f, rng: man_in_the_middle_qiskit(photons, rng=rng),
    ),
    AttackType.DETECTOR_BLINDING: (
        lambda photons, f, rng: detector_blinding(photons, fraction=f or 1.0, rng=rng),
        None,
    ),
    AttackType.TIME_SHIFT: (
        lambda photons, f, rng: time_shift_attack(photons, fraction=f or 0.5, rng=rng),
        None,
    ),
    AttackType.ADAPTIVE_EVE: (
        lambda photons, f, rng: adaptive_eve(photons, fraction=f or 0.2, rng=rng),
        None,
    ),
    AttackType.BREIDBART: (
        lambda photons, f, rng: breidbart_attack(photons, f, rng=rng),
        lambda photons, f, rng: breidbart_attack_qiskit(photons, f, rng=rng),
    ),
    AttackType.ANCILLA_ENTANGLE: (
        lambda photons, f, rng: (_raise_ancilla_use_run_trial()),
        None,
    ),
}


def _raise_ancilla_use_run_trial() -> Tuple[List[Photon], List[SimEvent]]:
    """Sentinel — ancilla attack is session-level, not a photon-list handler."""
    raise NotImplementedError(
        "AttackType.ANCILLA_ENTANGLE is quantum-only and requires run_ancilla_trial() "
        "in simulate.py — not apply_attack()."
    )


class BaseBackend(ABC):
    """Abstract base class representing a BB84 execution backend."""

    @abstractmethod
    def apply_attack(
        self,
        photons: List[Photon],
        attack: AttackType,
        fraction: float,
        rng: random.Random,
    ) -> Tuple[List[Photon], List[SimEvent]]:
        """Apply the specified attack to the list of photons."""
        pass


class FastBackend(BaseBackend):
    """Backend running purely classical shortcuts."""

    def apply_attack(
        self, photons: List[Photon], attack: AttackType, fraction: float, rng: random.Random
    ) -> Tuple[List[Photon], List[SimEvent]]:
        if attack not in ATTACK_REGISTRY:
            raise ValueError(f"unknown attack: {attack}")
        fast_handler, _ = ATTACK_REGISTRY[attack]
        return fast_handler(photons, fraction, rng)


class QiskitBackend(BaseBackend):
    """Backend executing real Qiskit Aer circuits; fails if no quantum implementation is available."""

    def apply_attack(
        self, photons: List[Photon], attack: AttackType, fraction: float, rng: random.Random
    ) -> Tuple[List[Photon], List[SimEvent]]:
        if attack not in ATTACK_REGISTRY:
            raise ValueError(f"unknown attack: {attack}")
        _, quantum_handler = ATTACK_REGISTRY[attack]
        if quantum_handler is None:
            raise NotImplementedError(
                f"Attack {attack.name} has no Qiskit quantum implementation."
            )
        return quantum_handler(photons, fraction, rng)


class HybridBackend(BaseBackend):
    """Backend preferring Qiskit Aer circuits, falling back to classical simulation with warnings."""

    def apply_attack(
        self, photons: List[Photon], attack: AttackType, fraction: float, rng: random.Random
    ) -> Tuple[List[Photon], List[SimEvent]]:
        if attack not in ATTACK_REGISTRY:
            raise ValueError(f"unknown attack: {attack}")
        fast_handler, quantum_handler = ATTACK_REGISTRY[attack]
        if quantum_handler is not None:
            return quantum_handler(photons, fraction, rng)

        # Fallback to classical fast_handler + engine fallback tagging
        photons_out, events = fast_handler(photons, fraction, rng)
        return photons_out, _with_engine_fallback(events)


_FAST_BACKEND = FastBackend()
_HYBRID_BACKEND = HybridBackend()


def apply_attack(
    photons: List[Photon],
    attack: AttackType,
    fraction: float = 0.0,
    rng: random.Random | None = None,
    engine: Literal["fast", "quantum"] | BaseBackend = "fast",
) -> Tuple[List[Photon], List[SimEvent]]:
    """Dispatch to the selected Eve strategy. O(n). Returns (photons, events).

    engine="fast": classical shortcuts (default, unchanged behavior).
    engine="quantum": Qiskit Aer for INTERCEPT_RESEND / FRACTIONAL / BREIDBART /
    MITM; other attacks fall back to classical with
    details["engine_fallback"]=True.
    """
    rng = rng or random.Random()

    if attack is AttackType.ANCILLA_ENTANGLE:
        raise NotImplementedError(
            "AttackType.ANCILLA_ENTANGLE is quantum-only. "
            "Use simulate.run_ancilla_trial() instead of apply_attack()."
        )

    if isinstance(engine, BaseBackend):
        backend = engine
    elif engine == "quantum":
        backend = _HYBRID_BACKEND
    elif engine == "fast":
        backend = _FAST_BACKEND
    else:
        raise ValueError(f"unknown engine or backend: {engine}")

    return backend.apply_attack(photons, attack, fraction, rng)
