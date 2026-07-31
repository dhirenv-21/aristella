"""
cirq_backend.py — Cirq quantum simulator backend, built to be a genuine
cross-framework validation of the Qiskit path, including under realistic
hardware noise -- not just the trivial noiseless case.

How noise equivalence works
----------------------------
Both backends derive their noise objects from the SAME
noise_physics.NoiseProfile parameters (T1, T2, gate_time, gate_error,
readout_error_01/10):
  - Qiskit builds a NoiseModel via thermal_relaxation_error + depolarizing_error
  - Cirq builds the equivalent per-gate channel directly:
      cirq.amplitude_damp(gamma1)   -- T1 energy relaxation
      cirq.phase_damp(gamma_phi)    -- T2 pure dephasing
      cirq.depolarize(gate_error)   -- calibration/control error
    applied after every gate (X, H), using the exact gamma1/gamma_phi
    values noise_physics.NoiseProfile.damping_gammas() computes -- the
    same numbers Qiskit's thermal_relaxation_error resolves to internally.
  - Readout error is applied identically on both backends: as a classical
    post-measurement bit-flip with asymmetric probabilities
    (readout_error_01, readout_error_10), which is how Qiskit's
    ReadoutError model works internally too -- so this isn't an
    approximation unique to the Cirq path, it's the same underlying model.

This is what makes "Qiskit and Cirq agree under noise_profile=X" a
meaningful, checkable claim rather than two frameworks that merely share
a profile name.
"""

from __future__ import annotations

import numpy as np
import cirq

from .noise_physics import NoiseProfile, get_profile, profile_version

_QUBIT = cirq.LineQubit(0)


def _cirq_circuit_with_noise(bit: int, alice_basis: int, bob_basis: int,
                               profile: NoiseProfile) -> cirq.Circuit:
    if bit not in (0, 1) or alice_basis not in (0, 1) or bob_basis not in (0, 1):
        raise ValueError("bit, alice_basis, bob_basis must each be 0 or 1")

    noisy = profile.name != "ideal"

    circuit = cirq.Circuit()

    def _apply_gate(gate, gate_name: str):
        circuit.append(gate(_QUBIT))
        if noisy:
            gamma1, gamma_phi = profile.damping_gammas(gate_name)
            gate_error = profile.gate_calibration_for(gate_name).error
            if gamma1 > 0:
                circuit.append(cirq.amplitude_damp(gamma1).on(_QUBIT))
            if gamma_phi > 0:
                circuit.append(cirq.phase_damp(gamma_phi).on(_QUBIT))
            if gate_error > 0:
                circuit.append(cirq.depolarize(gate_error).on(_QUBIT))

    def _apply_h():
        if profile.uses_native_gate_calibrations:
            _apply_gate(cirq.rz(np.pi / 2), "rz")
            _apply_gate(cirq.XPowGate(exponent=0.5), "sx")
            _apply_gate(cirq.rz(np.pi / 2), "rz")
        else:
            _apply_gate(cirq.H, "h")

    if bit == 1:
        _apply_gate(cirq.X, "x")
    if alice_basis == 1:
        _apply_h()
    if bob_basis == 1:
        _apply_h()

    circuit.append(cirq.measure(_QUBIT, key="m"))
    return circuit


_CIRCUIT_CACHE: dict[tuple[str, int, int, int, int], cirq.Circuit] = {}


def _get_circuit(profile_name: str, bit: int, alice_basis: int, bob_basis: int) -> cirq.Circuit:
    # Cache key includes profile_version so that re-registering a custom
    # profile under an existing name (e.g. replaying a freshly-captured
    # calibration snapshot as "presentation_twin" again) rebuilds the
    # circuit from the new physics instead of silently reusing one built
    # from the previous snapshot -- mirrors the same fix in quantum.py so
    # Qiskit and Cirq can never drift apart on this.
    key = (profile_name, profile_version(profile_name), bit, alice_basis, bob_basis)
    if key not in _CIRCUIT_CACHE:
        profile = get_profile(profile_name)
        _CIRCUIT_CACHE[key] = _cirq_circuit_with_noise(bit, alice_basis, bob_basis, profile)
    return _CIRCUIT_CACHE[key]


def _apply_readout_error(true_outcomes: np.ndarray, profile: NoiseProfile,
                          rng: np.random.Generator) -> np.ndarray:
    """Classical post-measurement bit-flip, matching how Qiskit's
    ReadoutError model works internally: an ideal quantum measurement
    outcome is generated first, then independently misclassified with
    P(read 1 | true 0) = readout_error_01 and P(read 0 | true 1) =
    readout_error_10. Applying this identically on both backends is what
    keeps the readout-error contribution genuinely comparable, not just
    similarly-named.
    """
    if profile.readout_error_01 == 0 and profile.readout_error_10 == 0:
        return true_outcomes

    out = true_outcomes.copy()
    zeros_mask = true_outcomes == 0
    ones_mask = true_outcomes == 1

    flip_01 = rng.random(zeros_mask.sum()) < profile.readout_error_01
    flip_10 = rng.random(ones_mask.sum()) < profile.readout_error_10

    out_zeros = out[zeros_mask]
    out_zeros[flip_01] = 1
    out[zeros_mask] = out_zeros

    out_ones = out[ones_mask]
    out_ones[flip_10] = 0
    out[ones_mask] = out_ones

    return out


_SHARED_SIMULATOR = cirq.Simulator()


def measure_single_cirq(bit: int, alice_basis: int, bob_basis: int,
                         noise_profile: str = "ideal", seed: int | None = None) -> int:
    """One real quantum measurement via Cirq -- for demos/cross-checks."""
    profile = get_profile(noise_profile)
    circuit = _get_circuit(noise_profile, bit, alice_basis, bob_basis)
    simulator = cirq.Simulator(seed=seed) if seed is not None else _SHARED_SIMULATOR
    result = simulator.run(circuit, repetitions=1)
    outcome = np.array([int(result.measurements["m"][0][0])], dtype=np.int8)
    rng = np.random.default_rng(seed)
    outcome = _apply_readout_error(outcome, profile, rng)
    return int(outcome[0])


def measure_batch_cirq(alice_bits: np.ndarray, alice_bases: np.ndarray,
                        bob_bases: np.ndarray, seed: int | None = None,
                        noise_profile: str = "ideal") -> np.ndarray:
    """Batched Cirq measurement, grouped by (bit, alice_basis, bob_basis)
    combination -- same performance strategy as the Qiskit path in
    quantum.py. Supports the full noise_profile range (ideal + Digital
    Twin profiles), built from the same physical parameters as the Qiskit
    NoiseModel -- see module docstring.
    """
    alice_bits = np.asarray(alice_bits, dtype=np.int8)
    alice_bases = np.asarray(alice_bases, dtype=np.int8)
    bob_bases = np.asarray(bob_bases, dtype=np.int8)

    n = len(alice_bits)
    if n == 0:
        return np.array([], dtype=np.int8)
    if not (len(alice_bases) == len(bob_bases) == n):
        raise ValueError("alice_bits, alice_bases, bob_bases must be the same length")

    profile = get_profile(noise_profile)
    rng = np.random.default_rng(seed)
    # Cirq's Simulator takes its seed at construction time, not per .run()
    # call -- build a freshly-seeded simulator when reproducibility is
    # requested, otherwise reuse the shared unseeded instance.
    simulator = cirq.Simulator(seed=int(rng.integers(0, 2**31))) if seed is not None else _SHARED_SIMULATOR

    out = np.empty(n, dtype=np.int8)
    keys_arr = np.stack([alice_bits, alice_bases, bob_bases], axis=1)

    for combo in [(b, a, k) for b in (0, 1) for a in (0, 1) for k in (0, 1)]:
        mask = np.all(keys_arr == np.array(combo), axis=1)
        group_size = int(mask.sum())
        if group_size == 0:
            continue
        circuit = _get_circuit(noise_profile, *combo)
        result = simulator.run(circuit, repetitions=group_size)
        measurements = result.measurements["m"].flatten().astype(np.int8)
        rng.shuffle(measurements)
        out[mask] = measurements

    out = _apply_readout_error(out, profile, rng)
    return out
