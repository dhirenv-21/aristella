"""
validation.py — cross-framework and theory-vs-simulation validation
utilities. These exist to let you make a checkable claim ("Qiskit and
Cirq agree to within X%, and both agree with the closed-form analytic
prediction to within Y%") rather than an unverified one ("we used two
frameworks").
"""

from __future__ import annotations

import numpy as np

from .keygen import generate_bits_and_bases, generate_bases_only
from .quantum import measure_batch
from .noise_physics import get_profile


def cross_validate_profile(noise_profile: str, n_qubits: int = 2000,
                             seed: int = 0) -> dict:
    """Runs the SAME bits/bases through both the Qiskit and Cirq backends
    under the same noise profile (same underlying physical parameters —
    see noise_physics.py) and reports how closely their empirical QBER
    matches, plus how both compare to the closed-form analytic prediction.

    Returns a dict suitable for direct display in a dashboard "validation"
    panel or inclusion in a technical report.
    """
    alice_bits, alice_bases = generate_bits_and_bases(n_qubits, seed=seed)
    bob_bases = generate_bases_only(n_qubits, seed=(seed + 1))

    def _qber_for(backend: str) -> float:
        bob_results = measure_batch(
            alice_bits, alice_bases, bob_bases, seed=seed,
            noise_profile=noise_profile, backend=backend,
        )
        match_mask = alice_bases == bob_bases
        alice_sifted = alice_bits[match_mask]
        bob_sifted = bob_results[match_mask]
        if len(alice_sifted) == 0:
            return float("nan")
        return float(np.mean(alice_sifted != bob_sifted))

    qiskit_qber = _qber_for("qiskit")
    cirq_qber = _qber_for("cirq")
    analytic_qber = get_profile(noise_profile).analytic_expected_qber()

    return {
        "noise_profile": noise_profile,
        "n_qubits": n_qubits,
        "qiskit_qber": qiskit_qber,
        "cirq_qber": cirq_qber,
        "analytic_expected_qber": analytic_qber,
        "qiskit_vs_cirq_abs_diff": abs(qiskit_qber - cirq_qber),
        "qiskit_vs_analytic_abs_diff": abs(qiskit_qber - analytic_qber),
        "cirq_vs_analytic_abs_diff": abs(cirq_qber - analytic_qber),
    }


def parameter_sweep(param_name: str, values: list[float], base_profile: str = "ibm_manila_like",
                     n_qubits: int = 1000, seed: int = 0, trials: int = 5) -> list[dict]:
    """Sweeps one physical parameter (e.g. 't1_us') across a list of values,
    holding the rest of the base profile fixed, and reports mean simulated
    QBER at each point -- the classic sensitivity-analysis plot ("how does
    QBER degrade as T1 shortens?"). Returns a list of {value, mean_qber,
    std_qber} dicts, ready to hand to a plotting call.
    """
    from .noise_physics import register_custom_profile, get_profile as _get_profile

    base = _get_profile(base_profile)
    results = []

    for i, val in enumerate(values):
        kwargs = {
            "t1_us": base.t1_us, "t2_us": base.t2_us, "gate_time_ns": base.gate_time_ns,
            "gate_error": base.gate_error, "readout_error_01": base.readout_error_01,
            "readout_error_10": base.readout_error_10,
        }
        kwargs[param_name] = val
        sweep_name = f"_sweep_{param_name}_{i}"

        # t2 must stay <= 2*t1 -- if sweeping t1 downward, clamp t2 to be valid
        if param_name == "t1_us" and kwargs["t2_us"] > 2 * val:
            kwargs["t2_us"] = 2 * val * 0.95

        try:
            register_custom_profile(sweep_name, **kwargs)
        except ValueError:
            pass  # already registered from a prior call with the same name

        qbers = []
        for t in range(trials):
            alice_bits, alice_bases = generate_bits_and_bases(n_qubits, seed=seed + t)
            bob_bases = generate_bases_only(n_qubits, seed=seed + t + 1000)
            bob_results = measure_batch(alice_bits, alice_bases, bob_bases,
                                          seed=seed + t, noise_profile=sweep_name)
            match_mask = alice_bases == bob_bases
            qbers.append(float(np.mean(alice_bits[match_mask] != bob_results[match_mask])))

        results.append({
            param_name: val,
            "mean_qber": float(np.mean(qbers)),
            "std_qber": float(np.std(qbers)),
        })

    return results