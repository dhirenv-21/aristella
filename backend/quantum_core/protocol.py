"""
protocol.py — classical post-processing pipeline, in order:
  1. Sifting     — keep only matched-basis positions
  2. QBER        — sample a portion, estimate error rate, sacrifice sample
  3. Reconciliation — multi-pass bisection correction of remaining disagreements
  4. Privacy amplification — SHA-256 hash to erase any partial Eve knowledge
"""
import hashlib
import numpy as np


# ============================================================
# 1. Sifting
# ============================================================

def sift_key(alice_bits: np.ndarray, alice_bases: np.ndarray,
             bob_results: np.ndarray, bob_bases: np.ndarray
             ) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    alice_bits = np.asarray(alice_bits)
    alice_bases = np.asarray(alice_bases)
    bob_results = np.asarray(bob_results)
    bob_bases = np.asarray(bob_bases)
    if not (len(alice_bits) == len(alice_bases) == len(bob_results) == len(bob_bases)):
        raise ValueError("All inputs to sift_key must be the same length")

    match_mask = alice_bases == bob_bases
    return alice_bits[match_mask], bob_results[match_mask], match_mask


# ============================================================
# 2. QBER
# ============================================================

def calculate_qber(alice_sifted: np.ndarray, bob_sifted: np.ndarray,
                    sample_fraction: float = 0.5, seed: int | None = None
                    ) -> tuple[float, np.ndarray, np.ndarray]:
    alice_sifted = np.asarray(alice_sifted)
    bob_sifted = np.asarray(bob_sifted)
    if len(alice_sifted) != len(bob_sifted):
        raise ValueError("alice_sifted and bob_sifted must be the same length")

    n = len(alice_sifted)
    if n == 0:
        return 1.0, np.array([], dtype=np.int8), np.array([], dtype=np.int8)
    if not (0.0 <= sample_fraction <= 1.0):
        raise ValueError("sample_fraction must be in [0, 1]")

    sample_size = max(1, int(n * sample_fraction)) if sample_fraction > 0 else 0
    if sample_size == 0:
        return 1.0, alice_sifted.copy(), bob_sifted.copy()

    rng = np.random.default_rng(seed)
    sample_idx = rng.choice(n, size=sample_size, replace=False)
    mismatches = int(np.sum(alice_sifted[sample_idx] != bob_sifted[sample_idx]))
    qber = mismatches / sample_size

    remaining_mask = np.ones(n, dtype=bool)
    remaining_mask[sample_idx] = False
    return qber, alice_sifted[remaining_mask], bob_sifted[remaining_mask]


# ============================================================
# 3. Reconciliation
# ============================================================

def bisect_find_error_index(a_block: np.ndarray, b_block: np.ndarray,
                             indices: np.ndarray, start: int = 0,
                             end: int | None = None) -> int:
    if end is None:
        end = len(a_block)
    if end - start == 1:
        return int(indices[start])
    mid = start + (end - start) // 2
    left_diff = int(np.sum(a_block[start:mid] != b_block[start:mid]))
    if left_diff > 0:
        return bisect_find_error_index(a_block, b_block, indices, start, mid)
    return bisect_find_error_index(a_block, b_block, indices, mid, end)


def correct_block_errors(a_block: np.ndarray, b_block: np.ndarray,
                          indices: np.ndarray, max_iterations: int | None = None
                          ) -> tuple[np.ndarray, list[int]]:
    if max_iterations is None:
        max_iterations = len(a_block)
    found: list[int] = []
    b_work = b_block.copy()
    local_indices = np.arange(len(a_block))

    for _ in range(max_iterations):
        if np.array_equal(a_block, b_work):
            break
        pos = bisect_find_error_index(a_block, b_work, local_indices)
        err_idx = int(indices[pos])
        found.append(err_idx)
        b_work[pos] ^= 1

    return b_work, found


def reconcile_key(alice_key: np.ndarray, bob_key: np.ndarray,
                   block_size: int = 16, passes: int = 3,
                   seed: int | None = None) -> tuple[np.ndarray, list[int]]:
    """Multi-pass, randomly-reshuffled block reconciliation — catches
    even-numbered error patterns (e.g. bit swaps) a single pass would miss."""
    alice_key = np.asarray(alice_key)
    bob_key = np.asarray(bob_key).copy()
    n = len(alice_key)
    if n == 0:
        return bob_key, []

    rng = np.random.default_rng(seed)
    all_corrections: set[int] = set()

    for _ in range(passes):
        perm = rng.permutation(n)
        n_blocks = max(1, len(perm) // block_size)
        for i in range(n_blocks):
            s, e = i * block_size, min((i + 1) * block_size, len(perm))
            if e - s < 2:
                continue
            block_positions = perm[s:e]
            a_blk = alice_key[block_positions]
            b_blk = bob_key[block_positions]
            if np.array_equal(a_blk, b_blk):
                continue
            corrected, found = correct_block_errors(a_blk, b_blk, block_positions)
            bob_key[block_positions] = corrected
            all_corrections.update(found)

    return bob_key, sorted(all_corrections)


# ============================================================
# 4. Privacy amplification
# ============================================================

def privacy_amplification(key_bits: np.ndarray, output_bits: int = 128) -> str:
    key_bits = np.asarray(key_bits)
    if len(key_bits) == 0:
        return ""
    key_str = ''.join(str(int(b)) for b in key_bits)
    digest = hashlib.sha256(key_str.encode()).digest()
    n_bytes = (output_bits + 7) // 8
    return digest[:n_bytes].hex()