"""
Sections:
  1. Circuit templates      — the 8 possible BB84 measurement circuits
  2. Digital Twin noise     — realistic IBM-hardware-like noise profiles,
                              built from noise_physics.NoiseProfile (the
                              same physical parameters the Cirq backend
                              also builds its noise channels from)
  3. Simulator management   — cached AerSimulator per noise profile
  4. Batch measurement      — every outcome comes from a REAL Aer execution

INVARIANT: no NumPy shortcut ever replaces simulation here. Every bit in
the output of measure_batch() is the result of an actual AerSimulator run.
"""
import numpy as np
from qiskit import QuantumCircuit, transpile
from qiskit_aer import AerSimulator
from qiskit_aer.noise import NoiseModel, thermal_relaxation_error, depolarizing_error, ReadoutError

from .noise_physics import (
    NoiseProfile,
    available_profile_names,
    get_profile,
    profile_version,
    register_custom_profile,
)


# Backward-compatible view of the built-in and currently registered profiles.
# New code should prefer available_profiles() and get_profile(), which also
# reflect profiles registered at runtime.
NOISE_PROFILES: dict[str, NoiseProfile] = {
    name: get_profile(name) for name in available_profile_names()
}


# ============================================================
# 1. Circuit templates
# ============================================================

def encode_qubit(bit: int, basis: int) -> QuantumCircuit:
    """Alice's encoding circuit. bit: 0/1. basis: 0=upright(Z), 1=diagonal(X)."""
    if bit not in (0, 1) or basis not in (0, 1):
        raise ValueError("bit and basis must each be 0 or 1")
    qc = QuantumCircuit(1, 1)
    if bit == 1:
        qc.x(0)
    if basis == 1:
        qc.h(0)
    return qc


def measurement_circuit(bit: int, alice_basis: int, bob_basis: int) -> QuantumCircuit:
    """Full circuit: encode + Bob's basis rotation + measure."""
    qc = encode_qubit(bit, alice_basis)
    if bob_basis == 1:
        qc.h(0)
    qc.measure(0, 0)
    return qc


_RAW_TEMPLATES = {
    (b, a, k): measurement_circuit(b, a, k)
    for b in (0, 1) for a in (0, 1) for k in (0, 1)
}


# ============================================================
# 2. Digital Twin noise profiles -- built from noise_physics.NoiseProfile
# ============================================================

def _build_qiskit_noise_model(profile: NoiseProfile) -> NoiseModel | None:
    """Builds a Qiskit NoiseModel from a backend-agnostic NoiseProfile.
    Returns None for the 'ideal' profile (no noise model = no overhead)."""
    if profile.name == "ideal":
        return None

    nm = NoiseModel()
    t1_s, t2_s = profile.t1_us * 1e-6, profile.t2_us * 1e-6
    if profile.uses_native_gate_calibrations:
        # A target transpiles H into native operations (normally RZ/SX/RZ),
        # so each physical instruction receives its own measured calibration.
        nm.add_basis_gates(list(profile.gate_calibrations))
        gate_items = profile.gate_calibrations.items()
    else:
        gate_items = ((gate, profile.gate_calibration_for(gate)) for gate in ("x", "h"))

    for gate, calibration in gate_items:
        thermal = thermal_relaxation_error(t1_s, t2_s, calibration.duration_ns * 1e-9)
        depol = depolarizing_error(calibration.error, 1)
        nm.add_all_qubit_quantum_error(thermal.compose(depol), [gate])

    nm.add_all_qubit_readout_error(ReadoutError([
        [1 - profile.readout_error_01, profile.readout_error_01],
        [profile.readout_error_10, 1 - profile.readout_error_10],
    ]))
    return nm


def available_profiles() -> list[str]:
    return available_profile_names()


def describe_profile(name: str) -> dict:
    """Human-readable spec sheet for a profile -- T1/T2/gate error/readout
    error plus derived quantities (damping gammas, analytic expected QBER).
    Intended for a dashboard info panel, not just internal use."""
    return get_profile(name).describe()


def create_custom_profile(name: str, t1_us: float, t2_us: float, gate_time_ns: float,
                            gate_error: float, readout_error_01: float,
                            readout_error_10: float) -> dict:
    """Registers a new noise profile from arbitrary parameters -- e.g. from
    dashboard sliders -- enabling live parameter-sweep exploration (how
    does QBER change as T1 degrades?) rather than being limited to the 3
    built-in presets. Returns the profile's descriptive spec sheet."""
    profile = register_custom_profile(name, t1_us, t2_us, gate_time_ns,
                                        gate_error, readout_error_01, readout_error_10)
    return profile.describe()


# ============================================================
# 3. Simulator management
# ============================================================

_SIMULATORS: dict[tuple[str, int], AerSimulator] = {}
_TRANSPILED_CACHE: dict[tuple[str, int], dict] = {}


def get_simulator(noise_profile: str = "ideal") -> AerSimulator:
    if noise_profile not in available_profile_names():
        raise ValueError(f"Unknown noise_profile '{noise_profile}'. Options: {available_profiles()}")
    cache_key = (noise_profile, profile_version(noise_profile))
    if cache_key not in _SIMULATORS:
        profile = get_profile(noise_profile)
        noise_model = _build_qiskit_noise_model(profile)
        _SIMULATORS[cache_key] = AerSimulator(method="statevector", noise_model=noise_model)
        # Drop any stale entries left behind by an earlier version of this
        # same profile name (e.g. a twin re-registered after loading an
        # updated calibration snapshot) so memory doesn't grow unbounded
        # across repeated recalibrate/replay cycles in a long-running demo.
        for stale_key in [k for k in _SIMULATORS if k[0] == noise_profile and k != cache_key]:
            del _SIMULATORS[stale_key]
    return _SIMULATORS[cache_key]


def _get_transpiled_templates(noise_profile: str) -> dict:
    cache_key = (noise_profile, profile_version(noise_profile))
    if cache_key not in _TRANSPILED_CACHE:
        sim = get_simulator(noise_profile)
        _TRANSPILED_CACHE[cache_key] = {
            key: transpile(qc, sim, optimization_level=0)
            for key, qc in _RAW_TEMPLATES.items()
        }
        for stale_key in [k for k in _TRANSPILED_CACHE if k[0] == noise_profile and k != cache_key]:
            del _TRANSPILED_CACHE[stale_key]
    return _TRANSPILED_CACHE[cache_key]


# ============================================================
# 4. Batch measurement (real quantum execution)
# ============================================================

def measure_single(bit: int, alice_basis: int, bob_basis: int,
                    noise_profile: str = "ideal", backend: str = "qiskit") -> int:
    """One real quantum measurement -- for demos/visualization/single-circuit display.

    backend="cirq" cross-validates against an independent framework. Both
    backends build their noise model from the SAME noise_physics.NoiseProfile
    parameters, so a given noise_profile name means the same physical thing
    on either backend.
    """
    if backend == "cirq":
        from .cirq_backend import measure_single_cirq
        return measure_single_cirq(bit, alice_basis, bob_basis, noise_profile=noise_profile)
    if backend != "qiskit":
        raise ValueError(f"Unknown backend '{backend}'. Choose 'qiskit' or 'cirq'.")

    sim = get_simulator(noise_profile)
    qc = _get_transpiled_templates(noise_profile)[(bit, alice_basis, bob_basis)]
    counts = sim.run(qc, shots=1).result().get_counts()
    return int(max(counts, key=counts.get))


def measure_batch(alice_bits: np.ndarray, alice_bases: np.ndarray,
                   bob_bases: np.ndarray, seed: int | None = None,
                   noise_profile: str = "ideal", backend: str = "qiskit") -> np.ndarray:
    """
    Real-quantum batch measurement. Groups qubits by their 8 possible
    (bit, alice_basis, bob_basis) circuit types and runs ONE Aer call per
    type (shots=group_size) -- a batching optimization, never a bypass.
    Fully seeded for reproducibility.

    backend="cirq" routes to an independent Cirq simulation of the same
    circuits AND the same physical noise parameters (via noise_physics.py),
    enabling genuine cross-framework validation on noisy runs, not just
    the trivial ideal case.
    """
    if backend == "cirq":
        from .cirq_backend import measure_batch_cirq
        return measure_batch_cirq(alice_bits, alice_bases, bob_bases, seed=seed,
                                    noise_profile=noise_profile)
    if backend != "qiskit":
        raise ValueError(f"Unknown backend '{backend}'. Choose 'qiskit' or 'cirq'.")

    alice_bits = np.asarray(alice_bits, dtype=np.int8)
    alice_bases = np.asarray(alice_bases, dtype=np.int8)
    bob_bases = np.asarray(bob_bases, dtype=np.int8)

    n = len(alice_bits)
    if n == 0:
        return np.array([], dtype=np.int8)
    if not (len(alice_bases) == len(bob_bases) == n):
        raise ValueError("alice_bits, alice_bases, bob_bases must be the same length")

    rng = np.random.default_rng(seed)
    sim = get_simulator(noise_profile)
    templates = _get_transpiled_templates(noise_profile)

    out = np.empty(n, dtype=np.int8)
    keys_arr = np.stack([alice_bits, alice_bases, bob_bases], axis=1)

    for combo, circuit in templates.items():
        mask = np.all(keys_arr == np.array(combo), axis=1)
        group_size = int(mask.sum())
        if group_size == 0:
            continue
        result = sim.run(
            circuit, shots=group_size, seed_simulator=int(rng.integers(0, 2**31))
        ).result()
        counts = result.get_counts()
        outcomes = np.concatenate([
            np.full(int(counts.get('0', 0)), 0, dtype=np.int8),
            np.full(int(counts.get('1', 0)), 1, dtype=np.int8),
        ])
        rng.shuffle(outcomes)
        out[mask] = outcomes

    return out
