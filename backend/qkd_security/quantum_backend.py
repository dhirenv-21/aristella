"""Qiskit Aer backend helpers for real single-qubit prepare/measure batches.

Depends only on qiskit / qiskit_aer — no Photon / attacks imports.
Shared AerSimulator instance; batched run (one job for many circuits).
"""

from __future__ import annotations

import functools
import math
from typing import List

from qiskit import QuantumCircuit
from qiskit_aer import AerSimulator

# Shared simulator — do not construct AerSimulator() per call.
_SIM = AerSimulator()


@functools.lru_cache(maxsize=4)
def prepare_qubit(bit: int, basis: str) -> QuantumCircuit:
    """Build a 1-qubit prep circuit: X if bit==1, H if basis==\"X\". O(1)."""
    if bit not in (0, 1):
        raise ValueError("bit must be 0 or 1")
    if basis not in ("Z", "X"):
        raise ValueError('basis must be "Z" or "X"')

    qc = QuantumCircuit(1, 1)
    if bit == 1:
        qc.x(0)
    if basis == "X":
        qc.h(0)
    return qc


def build_measure_circuit(prep_circuit: QuantumCircuit, measure_basis: str) -> QuantumCircuit:
    """Copy prep circuit; H if measure_basis==\"X\"; then measure(0, 0). O(1)."""
    if measure_basis not in ("Z", "X"):
        raise ValueError('measure_basis must be "Z" or "X"')

    qc = prep_circuit.copy()
    if measure_basis == "X":
        qc.h(0)
    qc.measure(0, 0)
    return qc


def build_breidbart_measure_circuit(prep_circuit: QuantumCircuit) -> QuantumCircuit:
    """Copy prep; measure along Breidbart axis (22.5 deg between Z and X).

    Breidbart + eigenstate: cos(22.5)|0> + sin(22.5)|1> = Ry(pi/4)|0>.
    Projective measurement => apply inverse Ry(-pi/4) before Z-readout.

    Sign check (Alice |0>):
      Ry(-pi/4)|0> gives P(Z=0) = cos^2(pi/8) = cos^2(22.5 deg) ~ 0.854 (correct).
      Ry(-pi/8) would give cos^2(11.25 deg) ~ 0.96 (wrong axis).
      Ry(+pi/4) before measure flips toward -X hemisphere (swaps cos/sin roles).

    Does NOT use circuit cache (out of scope per project decision).
    """
    qc = prep_circuit.copy()
    qc.ry(-math.pi / 4, 0)
    qc.measure(0, 0)
    return qc


@functools.lru_cache(maxsize=8)
def get_cached_measure_circuit(bit: int, basis: str, measure_basis: str) -> QuantumCircuit:
    """Build or retrieve a cached 1-qubit prepare-and-measure circuit.

    Returns a unique static QuantumCircuit instance for each of the 8 possible
    (bit, basis, measure_basis) combinations.
    """
    prep = prepare_qubit(bit, basis)
    return build_measure_circuit(prep, measure_basis)


def run_batch(circuits: List[QuantumCircuit], shots: int = 1) -> List[int]:
    """Run all circuits in one AerSimulator.run(); return one bit per circuit. O(N).

    IMPORTANT: Multi-circuit jobs must use result.get_counts(i) for each index i.
    Calling get_counts() with no argument is only correct for a single-circuit job
    and can silently mis-attribute outcomes across photons in a batch.
    """
    if shots < 1:
        raise ValueError("shots must be >= 1")
    if not circuits:
        return []

    result = _SIM.run(circuits, shots=shots).result()
    bits: List[int] = []

    for i in range(len(circuits)):
        # Per-circuit counts — preserves input order ↔ output bit alignment.
        counts = result.get_counts(i)
        # shots=1 → dict like {'0': 1} or {'1': 1}. Take the observed key
        # (do not assume dict insertion order beyond the single entry).
        bitstring = next(iter(counts.keys()))
        # Bitstring mapping / endianness:
        # - These circuits are 1-qubit with measure(0, 0), so the key is '0'/'1'.
        # - If a future circuit had >1 classical bit, Qiskit uses little-endian
        #   strings: the RIGHTMOST character is classical bit 0 (qubit 0 here).
        # - We always extract classical bit 0 via bitstring[-1].
        measured_bit = int(bitstring[-1])
        bits.append(measured_bit)

    return bits


def build_ancilla_trial_circuit(
    bit: int,
    alice_basis: str,
    bob_basis: str,
    entangle_angle: float,
) -> QuantumCircuit:
    """2-qubit circuit: Alice prep on q0, CRX entangle with ancilla q1, Bob measures q0, Eve measures q1.

    Gate order: prep -> CRX(theta,0,1) -> Bob basis rotation + measure(0,0)
    -> Eve ancilla measure in Alice basis + measure(1,1).
    Partial entanglement (theta < pi) yields low QBER on Z, higher on X from statistics.
    """
    if bit not in (0, 1):
        raise ValueError("bit must be 0 or 1")
    if alice_basis not in ("Z", "X") or bob_basis not in ("Z", "X"):
        raise ValueError('bases must be "Z" or "X"')

    qc = QuantumCircuit(2, 2)
    if bit == 1:
        qc.x(0)
    if alice_basis == "X":
        qc.h(0)
    if entangle_angle > 0.0:
        qc.crx(entangle_angle, 0, 1)
    if bob_basis == "X":
        qc.h(0)
    qc.measure(0, 0)
    # Post-sift ancilla measure in Alice's basis (Eve knows preparation from intercept).
    if alice_basis == "X":
        qc.h(1)
    qc.measure(1, 1)
    return qc


def build_mitm_circuit(
    bit: int,
    alice_basis: str,
    eve_basis: str,
    *,
    verify_resend: bool = True,
) -> QuantumCircuit:
    """2-qubit MITM: Eve terminates Alice's qubit on q0, forges fresh q1 to Bob.

    Phase 1 (impersonate Bob): projectively measure Alice's state on q0.
    Phase 2 (impersonate Alice): classically controlled prep of |m> in Eve's basis on q1.

    When verify_resend=True, also measures q1 in Eve's basis (c1); c1 must equal c0.
    """
    if bit not in (0, 1):
        raise ValueError("bit must be 0 or 1")
    if alice_basis not in ("Z", "X") or eve_basis not in ("Z", "X"):
        raise ValueError('bases must be "Z" or "X"')

    n_clbits = 2 if verify_resend else 1
    qc = QuantumCircuit(2, n_clbits)

    # Alice prepares original photon on q0 (terminated by Eve).
    if bit == 1:
        qc.x(0)
    if alice_basis == "X":
        qc.h(0)

    # Eve intercepts toward Alice (impersonates Bob).
    if eve_basis == "X":
        qc.h(0)
    qc.measure(0, 0)

    # Eve forges a fresh photon on q1 toward Bob (impersonates Alice).
    qc.reset(1)
    with qc.if_test((0, 1)):
        qc.x(1)
    if eve_basis == "X":
        qc.h(1)

    if verify_resend:
        if eve_basis == "X":
            qc.h(1)
        qc.measure(1, 1)

    return qc


def run_batch_mitm(
    circuits: List[QuantumCircuit],
    shots: int = 1,
) -> List[tuple[int, int | None]]:
    """Run batched MITM circuits; return (intercept_bit, resend_verify_bit|None) per circuit."""
    if shots < 1:
        raise ValueError("shots must be >= 1")
    if not circuits:
        return []

    result = _SIM.run(circuits, shots=shots).result()
    pairs: List[tuple[int, int | None]] = []

    for i in range(len(circuits)):
        counts = result.get_counts(i)
        bitstring = next(iter(counts.keys()))
        intercept = int(bitstring[-1])
        verify = int(bitstring[-2]) if len(bitstring) >= 2 else None
        pairs.append((intercept, verify))

    return pairs


def run_batch_ancilla(
    circuits: List[QuantumCircuit],
    shots: int = 1,
    seed: int | None = None,
) -> List[tuple[int, int]]:
    """Run batched 2-qubit ancilla circuits; return (bob_bit, ancilla_bit) per circuit. O(N)."""
    if shots < 1:
        raise ValueError("shots must be >= 1")
    if not circuits:
        return []

    run_kwargs: dict = {}
    if seed is not None:
        run_kwargs["seed_simulator"] = seed
    result = _SIM.run(circuits, shots=shots, **run_kwargs).result()
    pairs: List[tuple[int, int]] = []
    for i in range(len(circuits)):
        counts = result.get_counts(i)
        bitstring = next(iter(counts.keys()))
        # 2 classical bits: c1 c0 (little-endian); q0->c0, q1->c1.
        bob_bit = int(bitstring[-1])
        ancilla_bit = int(bitstring[-2]) if len(bitstring) >= 2 else 0
        pairs.append((bob_bit, ancilla_bit))
    return pairs
