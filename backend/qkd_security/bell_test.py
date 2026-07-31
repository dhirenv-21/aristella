"""CHSH / Bell-test layer (optional add-on). Isolated from core BB84 / Adaptive Eve.

Generates entangled Bell rounds (H + CX), measures at standard CHSH angles,
and computes S. Does not modify simulate.py, attacks.py, or adaptive_duel.py.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence, Tuple

# Standard CHSH angles (degrees)
A0_DEG = 0.0
A1_DEG = 45.0
B0_DEG = 22.5
B1_DEG = 67.5

SETTING_PAIRS = (
    ("A0", "B0"),
    ("A0", "B1"),
    ("A1", "B0"),
    ("A1", "B1"),
)

ALICE_ANGLES = {"A0": A0_DEG, "A1": A1_DEG}
BOB_ANGLES = {"B0": B0_DEG, "B1": B1_DEG}


@dataclass
class BellConfig:
    """Toggle + fraction of total rounds used for Bell/CHSH tests."""

    enabled: bool = False
    bell_fraction: float = 0.08  # 5–10% typical
    shots_per_setting_min: int = 50  # ensure enough samples when N is small

    def __post_init__(self) -> None:
        if not 0.0 <= self.bell_fraction <= 1.0:
            raise ValueError("bell_fraction must be in [0, 1]")


@dataclass
class BellRound:
    """One CHSH trial outcome."""

    alice_setting: str
    bob_setting: str
    alice_bit: int  # 0 or 1
    bob_bit: int


@dataclass
class CHSHResult:
    """Plain CHSH statistics for dashboards."""

    chsh_value: float
    correlations: Dict[str, float]
    n_rounds: int
    bell_status: str  # Secure correlation vs Compromised
    eve_on_bell: bool = False
    details: Dict[str, float] = field(default_factory=dict)


def _deg_to_rad(deg: float) -> float:
    return deg * math.pi / 180.0


def allocate_bell_rounds(n_total: int, config: BellConfig) -> int:
    """How many of n_total rounds are Bell-test rounds. O(1)."""
    if not config.enabled or n_total <= 0:
        return 0
    m = int(round(n_total * config.bell_fraction))
    return max(0, min(n_total, m))


def _run_bell_circuit_batch(
    alice_deg: float,
    bob_deg: float,
    shots: int,
    eve_intercept: bool,
    rng: random.Random,
) -> List[Tuple[int, int]]:
    """Run H+CX (or Eve-destroyed) circuits; return list of (alice_bit, bob_bit). O(shots)."""
    from qiskit import QuantumCircuit
    from qiskit.providers.basic_provider import BasicSimulator

    if shots <= 0:
        return []

    qc = QuantumCircuit(2, 2)
    if eve_intercept:
        # Eve measures in Z and resends product state — destroys entanglement.
        # Prepare a random computational product state (classical residual).
        # Mix of |00>, |01>, |10>, |11> with equal weight ≈ no CHSH violation.
        # Faster classical sample without quantum advantage:
        return [(_rand_bit(rng), _rand_bit(rng)) for _ in range(shots)]

    # Honest Bell pair |Φ+> = (|00>+|11>)/√2
    qc.h(0)
    qc.cx(0, 1)
    # Spin-1/2 CHSH uses Bloch angle 2θ so E = cos(2(θa-θb)) → S → 2√2
    # at the standard degree settings (0, 45, 22.5, 67.5).
    qc.ry(-2.0 * _deg_to_rad(alice_deg), 0)
    qc.ry(-2.0 * _deg_to_rad(bob_deg), 1)
    qc.measure(0, 0)
    qc.measure(1, 1)

    backend = BasicSimulator()
    # Seed for reproducibility when supported
    seed = rng.randint(0, 2**31 - 1)
    job = backend.run(qc, shots=shots, seed_simulator=seed)
    counts = job.result().get_counts()

    outcomes: List[Tuple[int, int]] = []
    # Qiskit bitstrings are little-endian: c1 c0 → bob alice in our measure order
    for bitstring, count in counts.items():
        bits = bitstring.replace(" ", "")
        # two classical bits: last char is clbit 0 (Alice), first is clbit 1 (Bob)
        a = int(bits[-1])
        b = int(bits[-2]) if len(bits) > 1 else 0
        outcomes.extend([(a, b)] * int(count))

    rng.shuffle(outcomes)
    return outcomes[:shots]


def _rand_bit(rng: random.Random) -> int:
    return rng.randint(0, 1)


def generate_bell_rounds(
    n_bell: int,
    rng: random.Random | None = None,
    eve_intercept: bool = False,
) -> List[BellRound]:
    """Generate `n_bell` CHSH rounds with random A0/A1 × B0/B1 settings. O(n_bell).

    Uses Qiskit H+CX for honest entanglement; Eve path uses classical product noise.
    """
    rng = rng or random.Random()
    if n_bell <= 0:
        return []

    # Assign settings first, then batch by pair for efficient Qiskit shots
    assignments: List[Tuple[str, str]] = []
    for _ in range(n_bell):
        a_set = rng.choice(("A0", "A1"))
        b_set = rng.choice(("B0", "B1"))
        assignments.append((a_set, b_set))

    buckets: Dict[Tuple[str, str], int] = {pair: 0 for pair in SETTING_PAIRS}
    for pair in assignments:
        buckets[pair] += 1

    pool: Dict[Tuple[str, str], List[Tuple[int, int]]] = {}
    for a_set, b_set in SETTING_PAIRS:
        shots = buckets[(a_set, b_set)]
        pool[(a_set, b_set)] = _run_bell_circuit_batch(
            ALICE_ANGLES[a_set],
            BOB_ANGLES[b_set],
            shots,
            eve_intercept=eve_intercept,
            rng=rng,
        )

    cursors = {k: 0 for k in pool}
    rounds: List[BellRound] = []
    for a_set, b_set in assignments:
        idx = cursors[(a_set, b_set)]
        a_bit, b_bit = pool[(a_set, b_set)][idx]
        cursors[(a_set, b_set)] = idx + 1
        rounds.append(
            BellRound(
                alice_setting=a_set,
                bob_setting=b_set,
                alice_bit=a_bit,
                bob_bit=b_bit,
            )
        )
    return rounds


def correlation_e(rounds: Sequence[BellRound], alice_setting: str, bob_setting: str) -> float:
    """E(a,b) = <A B> with bits mapped {0,1} → {+1,-1}. O(m)."""
    vals: List[int] = []
    for r in rounds:
        if r.alice_setting == alice_setting and r.bob_setting == bob_setting:
            a = 1 if r.alice_bit == 0 else -1
            b = 1 if r.bob_bit == 0 else -1
            vals.append(a * b)
    if not vals:
        return 0.0
    return sum(vals) / len(vals)


def compute_chsh(rounds: Sequence[BellRound], eve_on_bell: bool = False) -> CHSHResult:
    """S = E(A0,B0) - E(A0,B1) + E(A1,B0) + E(A1,B1). O(m)."""
    e00 = correlation_e(rounds, "A0", "B0")
    e01 = correlation_e(rounds, "A0", "B1")
    e10 = correlation_e(rounds, "A1", "B0")
    e11 = correlation_e(rounds, "A1", "B1")
    s = e00 - e01 + e10 + e11
    correlations = {
        "E(A0,B0)": e00,
        "E(A0,B1)": e01,
        "E(A1,B0)": e10,
        "E(A1,B1)": e11,
    }
    status = (
        "Quantum correlation present (Secure)"
        if s > 2.0
        else "Possible eavesdropping / Compromised"
    )
    return CHSHResult(
        chsh_value=s,
        correlations=correlations,
        n_rounds=len(rounds),
        bell_status=status,
        eve_on_bell=eve_on_bell,
        details={"classical_bound": 2.0, "tsirelson_bound": 2.0 * math.sqrt(2.0)},
    )


def bell_status_from_s(s: float) -> str:
    """Map S to Bell-test status string. O(1)."""
    if s > 2.0:
        return "Quantum correlation present (Secure)"
    return "Possible eavesdropping / Compromised"
