"""BB84 QKD Security & Attack Engine (Member 2)."""

from .models import (
    AttackType,
    NoiseConfig,
    Photon,
    PhotonJourney,
    SecurityResult,
    SecurityVerdict,
    SimEvent,
)
from .attacks import apply_attack
from .noise import apply_noise
from .security import analyze_security, estimate_key_rate
from .statistics import monte_carlo_analysis, run_experiment
from .simulate import run_ancilla_trial, run_trial
from .detectors import static_threshold_detector, windowed_wilson_detector
from .adaptive_duel import (
    AdaptiveComparisonResult,
    AdaptiveSearchResult,
    adaptive_eve_search,
    run_adaptive_comparison,
)
from .bell_test import BellConfig, CHSHResult, compute_chsh, generate_bell_rounds
from .two_tier import TwoTierResult, run_two_tier_trial

__version__ = "0.4.0"

__all__ = [
    "AttackType",
    "NoiseConfig",
    "Photon",
    "PhotonJourney",
    "SecurityResult",
    "SecurityVerdict",
    "SimEvent",
    "apply_attack",
    "apply_noise",
    "analyze_security",
    "estimate_key_rate",
    "run_trial",
    "run_ancilla_trial",
    "run_experiment",
    "monte_carlo_analysis",
    "static_threshold_detector",
    "windowed_wilson_detector",
    "adaptive_eve_search",
    "run_adaptive_comparison",
    "AdaptiveComparisonResult",
    "AdaptiveSearchResult",
    "BellConfig",
    "CHSHResult",
    "TwoTierResult",
    "generate_bell_rounds",
    "compute_chsh",
    "run_two_tier_trial",
    "__version__",
]
