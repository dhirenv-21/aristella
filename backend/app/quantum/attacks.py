"""Eve's eavesdropping strategies.

Each strategy describes how a single photon is disturbed in flight, plus how
much information Eve walks away with. Metadata and discovery are owned by
``attack_registry``; this module wires photon-level simulation for ``bb84.py``.
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from enum import Enum

from .attack_registry import registry

# Basis encoding: 0 = rectilinear (+), 1 = diagonal (x)
RECTILINEAR = 0
DIAGONAL = 1


class AttackStrategy(str, Enum):
    """All canonical attack IDs plus legacy aliases accepted by the API."""

    # Legacy aliases (backward compatible)
    NONE = "none"
    FRACTIONAL_INTERCEPT = "fractional_intercept"
    MITM = "mitm"
    PNS = "pns"

    # Canonical registry IDs
    NO_EVE = "no_eve"
    INTERCEPT_RESEND = "intercept_resend"
    FRACTIONAL = "fractional"
    BEAM_SPLITTING = "beam_splitting"
    PHOTON_NUMBER_SPLITTING = "photon_number_splitting"
    NOISE_INJECTION = "noise_injection"
    MAN_IN_THE_MIDDLE = "man_in_the_middle"
    DETECTOR_BLINDING = "detector_blinding"
    TIME_SHIFT = "time_shift"
    ADAPTIVE_EVE = "adaptive_eve"
    BREIDBART = "breidbart"
    ANCILLA_ENTANGLE = "ancilla_entangle"


@dataclass(frozen=True)
class InterceptOutcome:
    """What happened to one photon as it crossed Eve's segment of the fibre."""

    intercepted: bool
    out_bit: int
    out_basis: int
    eve_bit: int | None = None
    eve_basis: int | None = None
    passive_copy: bool = False
    lost: bool = False


@dataclass(frozen=True)
class AttackProfile:
    """Static description of a strategy, used for UI copy and scoring."""

    key: AttackStrategy
    label: str
    summary: str
    expected_qber: float
    expected_info: float
    breaks_authentication: bool
    stealth: str


def _build_profiles() -> dict[AttackStrategy, AttackProfile]:
    profiles: dict[AttackStrategy, AttackProfile] = {}
    for strategy in AttackStrategy:
        reg = registry.get(strategy.value)
        profiles[strategy] = AttackProfile(
            key=strategy,
            label=reg.label,
            summary=reg.summary,
            expected_qber=reg.expected_qber,
            expected_info=reg.expected_info,
            breaks_authentication=reg.breaks_authentication,
            stealth=reg.stealth,
        )
    return profiles


PROFILES: dict[AttackStrategy, AttackProfile] = _build_profiles()


def _passthrough(bit: int, basis: int) -> InterceptOutcome:
    return InterceptOutcome(intercepted=False, out_bit=bit, out_basis=basis)


def _intercept_resend(
    strength: float, bit: int, basis: int, rng: random.Random
) -> InterceptOutcome:
    if rng.random() >= strength:
        return _passthrough(bit, basis)
    eve_basis = rng.randint(0, 1)
    eve_bit = bit if eve_basis == basis else rng.randint(0, 1)
    return InterceptOutcome(
        intercepted=True,
        out_bit=eve_bit,
        out_basis=eve_basis,
        eve_bit=eve_bit,
        eve_basis=eve_basis,
    )


def intercept(
    strategy: AttackStrategy,
    strength: float,
    bit: int,
    basis: int,
    rng: random.Random,
) -> InterceptOutcome:
    """Push one photon through Eve's segment and report what comes out."""

    canonical = registry.resolve_key(strategy.value)

    if canonical == "no_eve" or strength <= 0.0:
        return _passthrough(bit, basis)

    if canonical in ("intercept_resend", "fractional"):
        return _intercept_resend(strength, bit, basis, rng)

    if canonical in ("beam_splitting", "photon_number_splitting"):
        multiphoton_rate = (0.26 if canonical == "beam_splitting" else 0.22) * strength
        if rng.random() < multiphoton_rate:
            return InterceptOutcome(
                intercepted=True,
                out_bit=bit,
                out_basis=basis,
                eve_bit=bit,
                eve_basis=basis,
                passive_copy=True,
            )
        if rng.random() < 0.04 * strength:
            return InterceptOutcome(
                intercepted=False, out_bit=bit, out_basis=basis, lost=True
            )
        return _passthrough(bit, basis)

    if canonical == "noise_injection":
        if rng.random() < strength:
            return InterceptOutcome(
                intercepted=True,
                out_bit=rng.randint(0, 1),
                out_basis=rng.randint(0, 1),
                eve_bit=None,
                eve_basis=None,
            )
        return _passthrough(bit, basis)

    if canonical == "man_in_the_middle":
        if rng.random() < strength:
            return InterceptOutcome(
                intercepted=True,
                out_bit=bit,
                out_basis=basis,
                eve_bit=bit,
                eve_basis=basis,
            )
        return _passthrough(bit, basis)

    if canonical == "detector_blinding":
        if rng.random() < 0.12 * strength:
            flipped = 1 - bit
            return InterceptOutcome(
                intercepted=True,
                out_bit=flipped,
                out_basis=basis,
                eve_bit=bit,
                eve_basis=basis,
                passive_copy=True,
            )
        return _passthrough(bit, basis)

    if canonical == "time_shift":
        if rng.random() < 0.06 * strength:
            return InterceptOutcome(
                intercepted=True,
                out_bit=rng.randint(0, 1),
                out_basis=basis,
                eve_bit=bit,
                eve_basis=basis,
            )
        return _passthrough(bit, basis)

    if canonical == "adaptive_eve":
        effective = min(strength, 0.35)
        return _intercept_resend(effective, bit, basis, rng)

    if canonical == "breidbart":
        if rng.random() >= strength:
            return _passthrough(bit, basis)
        eve_basis = rng.randint(0, 1)
        if eve_basis == basis:
            eve_bit = bit
        else:
            eve_bit = bit if rng.random() < 0.707 else 1 - bit
        return InterceptOutcome(
            intercepted=True,
            out_bit=eve_bit,
            out_basis=eve_basis,
            eve_bit=eve_bit,
            eve_basis=eve_basis,
        )

    if canonical == "ancilla_entangle":
        if rng.random() >= strength * 0.5:
            return _passthrough(bit, basis)
        eve_basis = basis
        eve_bit = bit
        out_bit = bit if rng.random() > 0.11 * strength else 1 - bit
        return InterceptOutcome(
            intercepted=True,
            out_bit=out_bit,
            out_basis=basis,
            eve_bit=eve_bit,
            eve_basis=eve_basis,
        )

    return _passthrough(bit, basis)
