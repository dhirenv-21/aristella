"""Centralized Canonical Attack Registry.

Single source of truth for attack discovery, metadata, alias resolution,
theoretical bounds, UI presentation hints, and execution dispatch.

All registered attacks are discovered dynamically without hardcoded counts.
Future attacks only need to call `register_attack()` to become available
throughout the application.
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional, Tuple


@dataclass(frozen=True)
class AttackProfile:
    """Canonical descriptor for an eavesdropping strategy."""

    id: str                                  # Unique canonical key (e.g. "man_in_the_middle")
    label: str                               # Display title
    summary: str                             # Physics explanation / description
    aliases: Tuple[str, ...] = ()            # Legacy or alternate keys (e.g. ("mitm",))
    expected_qber: float = 0.0               # Theoretical QBER at full strength
    expected_info: float = 0.0               # Theoretical Holevo information bound
    breaks_authentication: bool = False      # True if classical authentication fails
    stealth: str = "n/a"                     # Qualitative rating
    tunable: bool = False                    # True if strength slider applies
    strength_label: str = ""                 # Slider label text
    tone: str = "nominal"                    # "nominal" | "critical" | "elevated" | "quantum"
    quantum_supported: bool = False          # True if Qiskit Aer circuit runs

    # Execution handlers
    photon_handler: Optional[Callable] = None  # Single-photon intercept function (bb84.py)
    batch_handler: Optional[Callable] = None   # Batch Photon list function (qkd_security)


class AttackRegistry:
    """Central registry holding all attack definitions. Single Source of Truth."""

    def __init__(self) -> None:
        self._profiles: Dict[str, AttackProfile] = {}
        self._alias_map: Dict[str, str] = {}

    def register(self, profile: AttackProfile) -> AttackProfile:
        """Register an attack profile and map its aliases."""
        self._profiles[profile.id] = profile
        self._alias_map[profile.id] = profile.id
        for alias in profile.aliases:
            self._alias_map[alias] = profile.id
        return profile

    def resolve_key(self, key_or_alias: str) -> str:
        """Resolve any legacy key (e.g. 'mitm', 'none') to canonical ID ('man_in_the_middle')."""
        return self._alias_map.get(key_or_alias, key_or_alias)

    def get(self, key_or_alias: str) -> AttackProfile:
        """Retrieve an attack profile by key or alias, with safe fallback."""
        canonical_id = self.resolve_key(key_or_alias)
        if canonical_id in self._profiles:
            return self._profiles[canonical_id]
        # Return fallback if unknown key
        return list(self._profiles.values())[0]

    def list_all(self) -> List[AttackProfile]:
        """Return all registered attack profiles dynamically."""
        return list(self._profiles.values())

    def to_api_catalogue(self) -> List[Dict[str, Any]]:
        """Export all registered attack profiles as a JSON-serializable list for API responses."""
        return [
            {
                "id": p.id,
                "key": p.id,
                "aliases": list(p.aliases),
                "label": p.label,
                "summary": p.summary,
                "description": p.summary,
                "expected_qber": p.expected_qber,
                "expected_info": p.expected_info,
                "breaks_authentication": p.breaks_authentication,
                "stealth": p.stealth,
                "tunable": p.tunable,
                "needs_fraction": p.tunable,
                "strength_label": p.strength_label,
                "tone": p.tone,
                "quantum_supported": p.quantum_supported,
                "quantum": p.quantum_supported,
            }
            for p in self.list_all()
        ]


# Singleton instance
registry = AttackRegistry()


def register_attack(profile: AttackProfile) -> AttackProfile:
    """Decorator or helper to register an attack profile."""
    return registry.register(profile)


# ---------------------------------------------------------------------------
# Default Attack Registration
# ---------------------------------------------------------------------------

register_attack(
    AttackProfile(
        id="no_eve",
        aliases=("none",),
        label="No Eve",
        summary="Quiet channel. Only intrinsic detector and fibre noise contribute to QBER.",
        expected_qber=0.0,
        expected_info=0.0,
        breaks_authentication=False,
        stealth="n/a",
        tunable=False,
        tone="nominal",
        quantum_supported=False,
    )
)

register_attack(
    AttackProfile(
        id="intercept_resend",
        aliases=(),
        label="Intercept-Resend",
        summary=(
            "Eve measures every photon in a randomly chosen basis and resends what she saw. "
            "She guesses the basis wrong half the time, corrupting half of those photons — "
            "a 25% error rate that BB84 detects immediately."
        ),
        expected_qber=0.25,
        expected_info=0.50,
        breaks_authentication=False,
        stealth="very low",
        tunable=False,
        tone="critical",
        quantum_supported=True,
    )
)

register_attack(
    AttackProfile(
        id="fractional",
        aliases=("fractional_intercept",),
        label="Fractional Intercept",
        summary=(
            "Eve intercepts only a slice of the pulse train, trading information for stealth. "
            "QBER rises to 25% x fraction, so a patient attacker can hide beneath the abort threshold."
        ),
        expected_qber=0.25,
        expected_info=0.50,
        breaks_authentication=False,
        stealth="tunable",
        tunable=True,
        strength_label="Intercepted fraction",
        tone="elevated",
        quantum_supported=True,
    )
)

register_attack(
    AttackProfile(
        id="beam_splitting",
        aliases=(),
        label="Beam Splitting",
        summary=(
            "Against a weak-coherent source, Eve splits off the extra photons in multi-photon pulses "
            "and stores them until bases are announced. She learns those bits with zero disturbance."
        ),
        expected_qber=0.0,
        expected_info=0.28,
        breaks_authentication=False,
        stealth="high",
        tunable=True,
        strength_label="Splitter coupling",
        tone="quantum",
        quantum_supported=False,
    )
)

register_attack(
    AttackProfile(
        id="photon_number_splitting",
        aliases=("pns",),
        label="Photon Number Splitting",
        summary=(
            "Eve selectively siphons photons from multi-photon pulses only, storing them in quantum memory. "
            "Zero QBER disturbance; countered by decoy states and privacy amplification."
        ),
        expected_qber=0.0,
        expected_info=0.35,
        breaks_authentication=False,
        stealth="high",
        tunable=True,
        strength_label="Multi-photon tap rate",
        tone="quantum",
        quantum_supported=False,
    )
)

register_attack(
    AttackProfile(
        id="man_in_the_middle",
        aliases=("mitm",),
        label="Man-in-the-Middle",
        summary=(
            "Eve terminates the channel, runs BB84 with Alice and again with Bob, and relays traffic. "
            "The quantum statistics look perfect — but she cannot forge the authentication tag on "
            "the classical channel, so the handshake fails."
        ),
        expected_qber=0.0,
        expected_info=1.0,
        breaks_authentication=True,
        stealth="high until authentication",
        tunable=False,
        tone="critical",
        quantum_supported=True,
    )
)

register_attack(
    AttackProfile(
        id="detector_blinding",
        aliases=(),
        label="Detector Blinding",
        summary=(
            "High-power laser shines into single-photon avalanche diodes (SPADs) to force them into "
            "linear mode. Eve controls detector triggers without disturbing QBER."
        ),
        expected_qber=0.0,
        expected_info=0.80,
        breaks_authentication=False,
        stealth="high",
        tunable=True,
        strength_label="Blinding power fraction",
        tone="critical",
        quantum_supported=False,
    )
)

register_attack(
    AttackProfile(
        id="time_shift",
        aliases=(),
        label="Time Shift Attack",
        summary=(
            "Eve shifts photon arrival times to exploit subtle efficiency mismatches between Bob's detectors. "
            "Biases detection outcomes without introducing state errors."
        ),
        expected_qber=0.02,
        expected_info=0.40,
        breaks_authentication=False,
        stealth="high",
        tunable=True,
        strength_label="Time shift delta",
        tone="elevated",
        quantum_supported=False,
    )
)

register_attack(
    AttackProfile(
        id="adaptive_eve",
        aliases=(),
        label="Adaptive Eve Ramp",
        summary=(
            "Eve dynamically monitors QBER feedback and ramps her attack strength up and down, "
            "continuously riding just below the abort threshold."
        ),
        expected_qber=0.09,
        expected_info=0.45,
        breaks_authentication=False,
        stealth="adaptive",
        tunable=True,
        strength_label="Max target QBER",
        tone="elevated",
        quantum_supported=False,
    )
)

register_attack(
    AttackProfile(
        id="breidbart",
        aliases=(),
        label="Breidbart Attack",
        summary=(
            "Eve measures in the optimal Breidbart basis (rotated pi/8 between rectilinear and diagonal). "
            "Maximizes information gain per unit of induced QBER (~14.6% error rate)."
        ),
        expected_qber=0.146,
        expected_info=0.585,
        breaks_authentication=False,
        stealth="medium",
        tunable=False,
        tone="quantum",
        quantum_supported=True,
    )
)

register_attack(
    AttackProfile(
        id="ancilla_entangle",
        aliases=(),
        label="Ancilla Entanglement",
        summary=(
            "Eve entangles each travelling photon with a local ancilla qubit. "
            "Probes the channel via quantum memory readout after basis announcement."
        ),
        expected_qber=0.11,
        expected_info=0.60,
        breaks_authentication=False,
        stealth="quantum memory bound",
        tunable=False,
        tone="quantum",
        quantum_supported=True,
    )
)

register_attack(
    AttackProfile(
        id="noise_injection",
        aliases=(),
        label="Noise Injection",
        summary=(
            "Eve scrambles the polarisation of a fraction of photons without measuring them. "
            "Pure denial of service — induces QBER to force a session abort."
        ),
        expected_qber=0.50,
        expected_info=0.0,
        breaks_authentication=False,
        stealth="none — purely disruptive",
        tunable=True,
        strength_label="Scrambled fraction",
        tone="elevated",
        quantum_supported=False,
    )
)
