"""
keygen.py — random bit/basis generation for Alice and Bob.
"""
import numpy as np


def generate_bits_and_bases(n_qubits: int, seed: int | None = None) -> tuple[np.ndarray, np.ndarray]:
    if n_qubits < 0:
        raise ValueError("n_qubits must be non-negative")
    rng = np.random.default_rng(seed)
    bits = rng.integers(0, 2, size=n_qubits, dtype=np.int8)
    bases = rng.integers(0, 2, size=n_qubits, dtype=np.int8)
    return bits, bases


def generate_bases_only(n_qubits: int, seed: int | None = None) -> np.ndarray:
    if n_qubits < 0:
        raise ValueError("n_qubits must be non-negative")
    rng = np.random.default_rng(seed)
    return rng.integers(0, 2, size=n_qubits, dtype=np.int8)