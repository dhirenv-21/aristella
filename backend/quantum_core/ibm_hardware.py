"""Optional IBM Quantum calibration integration.

This module is safe to import without an IBM account or the optional
``qiskit-ibm-runtime`` package.  The offline digital-twin workflow only needs
a saved :class:`CalibrationSnapshot`.
"""

from __future__ import annotations

from datetime import datetime, timezone
import json
import os
from pathlib import Path

from .digital_twin import CalibrationSnapshot, make_snapshot


def is_ibm_runtime_installed() -> bool:
    try:
        import qiskit_ibm_runtime  # noqa: F401
    except ImportError:
        return False
    return True


def is_ibm_configured() -> bool:
    """Return whether the non-secret connection settings are present."""
    return bool(os.getenv("IQP_API_TOKEN") and os.getenv("IQP_INSTANCE"))


def get_service():
    """Create an IBM Runtime client from environment variables.

    Required variables are ``IQP_API_TOKEN`` and ``IQP_INSTANCE``.  Keeping
    them outside the repository prevents accidental API-key exposure.
    """
    if not is_ibm_runtime_installed():
        raise RuntimeError(
            "IBM hardware support is optional. Install it with "
            "`pip install qiskit-ibm-runtime`."
        )
    token = os.getenv("IQP_API_TOKEN")
    instance = os.getenv("IQP_INSTANCE")
    if not token or not instance:
        raise RuntimeError(
            "IBM Quantum is not configured. Set IQP_API_TOKEN and IQP_INSTANCE "
            "in your environment; never commit either value."
        )

    from qiskit_ibm_runtime import QiskitRuntimeService

    return QiskitRuntimeService(token=token, instance=instance)


def fetch_calibration_snapshot(
    backend_name: str,
    qubit: int = 0,
    *,
    gate_name: str = "x",
    native_gate_names: tuple[str, ...] = ("x", "sx", "rz"),
) -> CalibrationSnapshot:
    """Download one qubit's calibration and convert it into an offline twin.

    The caller can save the returned snapshot and replay it later without any
    network connection. IBM's backend properties provide T1/T2, gate length,
    gate error, and readout error for this purpose.
    """
    if qubit < 0:
        raise ValueError("qubit must be non-negative")
    backend = get_service().backend(backend_name)
    properties = backend.properties(refresh=True)
    if properties is None:
        raise RuntimeError(f"Backend '{backend_name}' did not provide calibration properties.")

    try:
        gate_time = properties.gate_length(gate_name, qubit)
        gate_error = properties.gate_error(gate_name, qubit)
    except Exception as exc:
        raise RuntimeError(
            f"Backend '{backend_name}' has no usable calibration for gate '{gate_name}' "
            f"on qubit {qubit}. Choose a supported native one-qubit gate."
        ) from exc

    gate_calibrations = {}
    for native_gate in native_gate_names:
        try:
            duration = properties.gate_length(native_gate, qubit)
            error = properties.gate_error(native_gate, qubit)
        except Exception:
            # Backends do not all expose the same native-gate set. A missing
            # gate is normal; the snapshot retains every available one.
            continue
        if duration is not None and error is not None:
            gate_calibrations[native_gate] = {
                "duration_ns": float(duration) * 1e9,
                "error": float(error),
            }

    captured_at = getattr(properties, "last_update_date", None) or datetime.now(timezone.utc)
    return make_snapshot(
        backend_name=backend.name,
        qubit=qubit,
        captured_at=captured_at,
        t1_seconds=properties.t1(qubit),
        t2_seconds=properties.t2(qubit),
        gate_time_seconds=gate_time,
        gate_error=gate_error,
        readout_error=properties.readout_error(qubit),
        gate_name=gate_name,
        gate_calibrations=gate_calibrations,
    )


def estimate_asymmetric_readout_errors(
    zero_counts: dict[str, int], one_counts: dict[str, int],
) -> dict:
    """Derive separate 0→1 and 1→0 rates from two calibration experiments.

    ``zero_counts`` is measured after repeatedly preparing |0⟩ and
    ``one_counts`` after repeatedly preparing |1⟩. This pure function is easy
    to use with a saved job result and needs neither credentials nor network.
    """
    def binary_totals(counts: dict[str, int], prepared: str) -> tuple[int, int]:
        clean = {str(key).replace(" ", ""): int(value) for key, value in counts.items()}
        correct = clean.get(prepared, 0)
        incorrect = clean.get("1" if prepared == "0" else "0", 0)
        total = correct + incorrect
        if total <= 0:
            raise ValueError(f"No binary measurement counts for prepared |{prepared}⟩")
        return incorrect, total

    zero_wrong, zero_total = binary_totals(zero_counts, "0")
    one_wrong, one_total = binary_totals(one_counts, "1")
    return {
        "readout_error_01": zero_wrong / zero_total,
        "readout_error_10": one_wrong / one_total,
        "zero_shots": zero_total,
        "one_shots": one_total,
    }


def with_asymmetric_readout(
    snapshot: CalibrationSnapshot, zero_counts: dict[str, int], one_counts: dict[str, int],
) -> CalibrationSnapshot:
    """Return a copy of a snapshot upgraded with measured directional errors."""
    rates = estimate_asymmetric_readout_errors(zero_counts, one_counts)
    values = snapshot.to_dict()
    values.update(
        readout_error_01=rates["readout_error_01"],
        readout_error_10=rates["readout_error_10"],
        readout_model="asymmetric_from_prepared_zero_and_one_counts",
    )
    return CalibrationSnapshot.from_dict(values)


def build_readout_calibration_circuits():
    """Return the two tiny circuits needed to measure directional readout error."""
    from qiskit import QuantumCircuit

    zero = QuantumCircuit(1, 1, name="readout_zero")
    zero.measure(0, 0)
    one = QuantumCircuit(1, 1, name="readout_one")
    one.x(0)
    one.measure(0, 0)
    return zero, one


def run_asymmetric_readout_calibration(
    backend_name: str, qubit: int = 0, *, shots: int = 1_024,
) -> dict:
    """Run the two bounded readout experiments on IBM hardware.

    This explicitly submits only two one-qubit circuits. The returned counts
    can be saved and passed to :func:`with_asymmetric_readout`, allowing the
    calibrated twin to be replayed offline later.
    """
    if qubit < 0:
        raise ValueError("qubit must be non-negative")
    if not 100 <= shots <= 4_096:
        raise ValueError("shots must be between 100 and 4096 for readout calibration")

    from qiskit import transpile
    from qiskit_ibm_runtime import SamplerV2 as Sampler

    backend = get_service().backend(backend_name)
    zero, one = build_readout_calibration_circuits()
    circuits = [
        transpile(circuit, backend=backend, initial_layout=[qubit], optimization_level=0)
        for circuit in (zero, one)
    ]
    job = Sampler(mode=backend).run(circuits, shots=shots)
    results = job.result()
    return {
        "backend_name": backend.name,
        "qubit": qubit,
        "shots": shots,
        "zero_counts": dict(results[0].data.c.get_counts()),
        "one_counts": dict(results[1].data.c.get_counts()),
        "job_id": job.job_id(),
    }


def save_cached_hardware_result(result: dict, path: str | Path) -> None:
    """Save a completed hardware result for offline presentation replay."""
    Path(path).write_text(json.dumps(result, indent=2), encoding="utf-8")


def load_cached_hardware_result(path: str | Path) -> dict:
    file_path = Path(path)
    if not file_path.is_file():
        raise FileNotFoundError(f"No cached hardware result at '{file_path}'.")
    return json.loads(file_path.read_text(encoding="utf-8"))


def run_bb84_sample_on_hardware(
    backend_name: str,
    n_qubits: int = 20,
    *,
    qubit: int = 0,
    seed: int | None = None,
    shots_per_photon: int = 1,
    confirm: bool = False,
) -> dict:
    """Run a small BB84 batch on real IBM hardware and return the raw QBER.

    Each photon is its own tiny one-qubit circuit (prepare Alice's bit in her
    basis, apply Bob's basis choice, measure) submitted as a single batch job
    on the requested physical qubit -- the same Sampler pattern already used
    by :func:`run_asymmetric_readout_calibration`. This intentionally does
    not model channel transmission between two separate qubits; it uses one
    physical qubit as a stand-in for "prepare, then measure" noise, which is
    the same single-qubit noise picture the calibration-snapshot twin models
    offline. That makes the live result directly comparable to the twin's
    prediction for the same qubit.

    Capped at 100 photons and requires ``confirm=True`` on purpose: this
    submits a real job to shared hardware (queue time, and counts against
    your instance's usage), unlike the free, instant offline twin replay.
    """
    if not 1 <= n_qubits <= 100:
        raise ValueError("n_qubits must be between 1 and 100 for a hardware sample")
    if qubit < 0:
        raise ValueError("qubit must be non-negative")
    if not 1 <= shots_per_photon <= 8:
        raise ValueError("shots_per_photon must be between 1 and 8")
    if not confirm:
        raise RuntimeError(
            "Live BB84 submission sends a real job to IBM Quantum hardware "
            "(queue time + instance usage). Pass confirm=True to proceed; "
            "until then, capture a calibration snapshot and use the offline "
            "twin instead."
        )

    import random as _random

    from qiskit import QuantumCircuit, transpile
    from qiskit_ibm_runtime import SamplerV2 as Sampler

    rng = _random.Random(seed)
    alice_bits = [rng.randint(0, 1) for _ in range(n_qubits)]
    alice_bases = [rng.randint(0, 1) for _ in range(n_qubits)]
    bob_bases = [rng.randint(0, 1) for _ in range(n_qubits)]

    circuits = []
    for bit, a_basis, b_basis in zip(alice_bits, alice_bases, bob_bases):
        qc = QuantumCircuit(1, 1)
        if bit == 1:
            qc.x(0)
        if a_basis == 1:
            qc.h(0)
        # Measuring in the diagonal basis is H then measure in the
        # computational basis; if Bob's basis matches Alice's the two H
        # gates cancel and this reproduces her bit whenever nothing decohered.
        if b_basis == 1:
            qc.h(0)
        qc.measure(0, 0)
        circuits.append(qc)

    backend = get_service().backend(backend_name)
    transpiled = [
        transpile(circuit, backend=backend, initial_layout=[qubit], optimization_level=0)
        for circuit in circuits
    ]
    job = Sampler(mode=backend).run(transpiled, shots=shots_per_photon)
    results = job.result()

    bob_bits: list[int] = []
    for res in results:
        counts = {str(k).replace(" ", ""): int(v) for k, v in dict(res.data.c.get_counts()).items()}
        winning_outcome = max(counts, key=counts.get)
        bob_bits.append(int(winning_outcome))

    sifted_pairs = [
        (a_bit, b_bit)
        for a_bit, a_basis, b_basis, b_bit in zip(alice_bits, alice_bases, bob_bases, bob_bits)
        if a_basis == b_basis
    ]
    error_count = sum(1 for a_bit, b_bit in sifted_pairs if a_bit != b_bit)
    qber = (error_count / len(sifted_pairs)) if sifted_pairs else 0.0

    return {
        "backend_name": backend.name,
        "qubit": qubit,
        "n_qubits": n_qubits,
        "shots_per_photon": shots_per_photon,
        "seed": seed,
        "job_id": job.job_id(),
        "captured_at": datetime.now(timezone.utc).isoformat(),
        "alice_bits": alice_bits,
        "alice_bases": alice_bases,
        "bob_bases": bob_bases,
        "bob_bits": bob_bits,
        "sifted_length": len(sifted_pairs),
        "error_count": error_count,
        "qber": qber,
    }
