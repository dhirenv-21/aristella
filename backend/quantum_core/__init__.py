"""quantum_core — BB84 QKD simulation engine (Member A)."""
from .pipeline import run_full_protocol
from .keygen import generate_bits_and_bases, generate_bases_only
from .quantum import (
    measure_batch, measure_single, get_simulator,
    available_profiles, describe_profile, create_custom_profile,
    encode_qubit, measurement_circuit,
)
from .cirq_backend import measure_batch_cirq, measure_single_cirq
from .noise_physics import GateCalibration, NoiseProfile, get_profile, register_custom_profile
from .digital_twin import (
    CalibrationSnapshot, load_calibration_snapshot, profile_from_snapshot,
    save_calibration_snapshot,
)
from .validation import cross_validate_profile, parameter_sweep
from .protocol import (
    sift_key, calculate_qber, reconcile_key,
    correct_block_errors, bisect_find_error_index, privacy_amplification,
)

__all__ = [
    "run_full_protocol", "generate_bits_and_bases", "generate_bases_only",
    "measure_batch", "measure_single", "get_simulator",
    "available_profiles", "describe_profile", "create_custom_profile",
    "encode_qubit", "measurement_circuit",
    "measure_batch_cirq", "measure_single_cirq",
    "GateCalibration", "NoiseProfile", "get_profile", "register_custom_profile",
    "CalibrationSnapshot", "load_calibration_snapshot", "profile_from_snapshot",
    "save_calibration_snapshot",
    "cross_validate_profile", "parameter_sweep",
    "sift_key", "calculate_qber", "reconcile_key", "correct_block_errors",
    "bisect_find_error_index", "privacy_amplification",
]
