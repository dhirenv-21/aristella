"""
pipeline.py — run_full_protocol(): the single locked public entry point.
Members B/C/D should only ever need this import:
    from quantum_core import run_full_protocol
"""
import numpy as np

from .keygen import generate_bits_and_bases, generate_bases_only
from .noise_physics import get_profile
from .quantum import measure_batch
from .protocol import sift_key, calculate_qber, reconcile_key, privacy_amplification


def run_full_protocol(n_qubits: int, seed: int | None = None,
                       noise_profile: str = "ideal",
                       qber_threshold: float = 0.11,
                       reconcile: bool = False,
                       backend: str = "qiskit") -> dict:
    if n_qubits < 0:
        raise ValueError("n_qubits must be non-negative")

    alice_bits, alice_bases = generate_bits_and_bases(n_qubits, seed)
    bob_seed = (seed + 1) if seed is not None else None
    bob_bases = generate_bases_only(n_qubits, bob_seed)

    bob_results = measure_batch(
        alice_bits, alice_bases, bob_bases, seed=seed,
        noise_profile=noise_profile, backend=backend
    )

    alice_sifted, bob_sifted, match_mask = sift_key(alice_bits, alice_bases, bob_results, bob_bases)
    qber, alice_remaining, bob_remaining = calculate_qber(alice_sifted, bob_sifted, seed=seed)

    result = {
        "qber": qber,
        "sifted_length": len(alice_sifted),
        "final_key": alice_remaining,
        "match_mask": match_mask,
        "alice_bits": alice_bits,
        "alice_bases": alice_bases,
        "bob_results": bob_results,
        "bob_bases": bob_bases,
        "aborted": qber > qber_threshold,
        "noise_profile": noise_profile,
        "backend": backend,
        # Full spec sheet for the profile actually used, including digital
        # twin provenance (source backend/qubit/capture time) and staleness
        # when the profile came from a calibration snapshot. A dashboard's
        # "Twin view" can read this straight off run_full_protocol()'s
        # return value instead of needing a second call.
        "noise_profile_info": get_profile(noise_profile).describe(),
    }

    if reconcile and not result["aborted"]:
        bob_corrected, corrections = reconcile_key(alice_remaining, bob_remaining, seed=seed)
        result["reconciled_bob_key"] = bob_corrected
        result["corrections_made"] = len(corrections)
        result["hashed_key"] = privacy_amplification(alice_remaining)

    return result