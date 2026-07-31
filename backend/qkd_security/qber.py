"""QBER calculation on sifted BB84 bit strings."""

from __future__ import annotations

from typing import Sequence


def calculate_qber(alice_bits: Sequence[int], bob_bits: Sequence[int]) -> float:
    """Return Quantum Bit Error Rate = mismatches / length. O(n).

    Must be called on *sifted* bits only (matching bases). Using raw bits
    mixes basis mismatch with true errors and invalidates the security threshold.
    """
    if len(alice_bits) != len(bob_bits):
        raise ValueError("alice_bits and bob_bits must have the same length")
    n = len(alice_bits)
    if n == 0:
        raise ValueError("cannot compute QBER on empty sifted key")

    mismatches = 0
    for a, b in zip(alice_bits, bob_bits):
        if a != b:
            mismatches += 1
    return mismatches / n
