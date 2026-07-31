"""Shared data shapes for the BB84 security engine."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from enum import Enum
from typing import Any, Dict, List, Optional


class AttackType(Enum):
    """Eve strategies available in the attack engine."""

    NO_EVE = "no_eve"
    INTERCEPT_RESEND = "intercept_resend"
    FRACTIONAL = "fractional"
    BEAM_SPLITTING = "beam_splitting"
    PNS = "photon_number_splitting"
    MITM = "man_in_the_middle"
    DETECTOR_BLINDING = "detector_blinding"
    TIME_SHIFT = "time_shift"
    ADAPTIVE_EVE = "adaptive_eve"  # photon-stream ramp (unchanged behavior)
    BREIDBART = "breidbart"
    ANCILLA_ENTANGLE = "ancilla_entangle"  # quantum-only; use run_ancilla_trial()


class SecurityVerdict(Enum):
    SECURE = "Secure"
    LOW_RISK = "Low Risk"
    MEDIUM_RISK = "Medium Risk"
    HIGH_RISK = "High Risk"
    COMPROMISED = "Compromised"


@dataclass
class Photon:
    """One qubit in transit, with Eve/noise/Bob metadata for timelines."""

    bit: int
    basis: str
    photon_id: int = 0

    # Alice originals (set at prepare; never overwritten by Eve)
    alice_bit: Optional[int] = None
    alice_basis: Optional[str] = None

    # Eve metadata
    attacked: bool = False
    attack_name: str = "none"
    eve_basis: Optional[str] = None
    eve_measured_bit: Optional[int] = None
    photon_changed: bool = False
    is_multi_photon: bool = False  # used by simplified PNS

    # Noise / channel metadata
    lost: bool = False
    noise_applied: bool = False
    noise_kinds: List[str] = field(default_factory=list)

    # Bob / sifting
    bob_bit: Optional[int] = None
    bob_basis: Optional[str] = None
    detected: bool = True
    sifted: bool = False
    mismatch: bool = False

    def snapshot(self) -> Dict[str, Any]:
        """JSON-friendly photon state. O(1)."""
        return asdict(self)


@dataclass
class SimEvent:
    """One simulation event for logging / UI."""

    stage: str  # alice | eve | noise | bob | security
    event_type: str
    message: str
    photon_id: Optional[int] = None
    details: Dict[str, Any] = field(default_factory=dict)


@dataclass
class PhotonJourney:
    """Alice → Eve → Noise → Bob → Final for one photon."""

    photon_id: int
    alice: Dict[str, Any]
    eve: Dict[str, Any]
    noise: Dict[str, Any]
    bob: Dict[str, Any]
    final: Dict[str, Any]


@dataclass
class NoiseConfig:
    """Channel / detector noise parameters (all probabilities in [0, 1])."""

    bit_flip: float = 0.0
    photon_loss: float = 0.0
    depolarizing: float = 0.0
    dark_count: float = 0.0
    basis_drift: float = 0.0
    attenuation: float = 0.0
    detector_inefficiency: float = 0.0

    @property
    def effective_loss(self) -> float:
        """Combined drop probability (clamped). O(1)."""
        raw = (
            self.photon_loss
            + self.attenuation
            + self.detector_inefficiency
            - self.photon_loss * self.attenuation
        )
        return max(0.0, min(1.0, raw))


@dataclass
class SecurityResult:
    """Rich security analysis output for one experiment (API/UI friendly)."""

    qber: float
    threshold: float
    verdict: str
    key_rate_estimate: float

    total_photons_sent: int = 0
    sifted_photons: int = 0
    error_count: int = 0
    lost_photons: int = 0
    attacked_photons: int = 0
    attack_percentage: float = 0.0
    noise_percentage: float = 0.0
    attack_severity: float = 0.0
    detection_probability: float = 0.0

    security_score: float = 100.0
    explanation: str = ""
    recommendations: List[str] = field(default_factory=list)

    attack_type: str = AttackType.NO_EVE.value
    attack_fraction: float = 0.0
    detected_attack: str = AttackType.NO_EVE.value
    detection_confidence: float = 0.0

    event_log: List[SimEvent] = field(default_factory=list)
    photon_timeline: List[PhotonJourney] = field(default_factory=list)
    statistics: Dict[str, Any] = field(default_factory=dict)


@dataclass
class AncillaTrialResult:
    """Entanglement-assisted ancilla attack trial (quantum-only session)."""

    security: SecurityResult
    qber_rect: float
    qber_diag: float
    basis_qber_delta: float
    entanglement_probe_breach: bool
    breach_reason: str
    ancilla_bits_learned: int = 0
    sifted_rect: int = 0
    sifted_diag: int = 0
