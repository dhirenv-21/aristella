"""BB84 quantum key distribution simulator.

Runs the full protocol — preparation, transmission (optionally through Eve),
measurement, basis sifting, QBER estimation, error correction accounting and
privacy amplification — and emits a replayable event timeline as it goes.

The engine is deterministic given a seed, so an experiment stored in SQLite can
be replayed photon-for-photon.
"""

from __future__ import annotations

import math
import random
import uuid
from dataclasses import asdict, dataclass, field
from typing import Any, Iterator

from ..config import settings
from . import crypto
from .attacks import (
    DIAGONAL,
    PROFILES,
    RECTILINEAR,
    AttackStrategy,
    intercept,
)

# Human-readable ket labels for the four BB84 states.
STATE_LABELS = {
    (0, RECTILINEAR): "|0⟩",
    (1, RECTILINEAR): "|1⟩",
    (0, DIAGONAL): "|+⟩",
    (1, DIAGONAL): "|−⟩",
}


@dataclass
class PhotonRecord:
    """Everything that happened to one photon, for replay and inspection."""

    index: int
    alice_bit: int
    alice_basis: int
    state: str
    bob_basis: int
    bob_bit: int | None
    eve_intercepted: bool
    eve_basis: int | None
    eve_bit: int | None
    eve_passive: bool
    lost: bool
    basis_match: bool
    sifted: bool
    error: bool
    sampled: bool


@dataclass
class SimulationParams:
    photon_count: int = settings.default_photon_count
    attack: AttackStrategy = AttackStrategy.NONE
    attack_strength: float = 1.0
    channel_noise: float = settings.default_noise
    qber_threshold: float = settings.qber_threshold
    sample_fraction: float = settings.sample_fraction
    message: str | None = None
    seed: int | None = None

    def normalised(self) -> "SimulationParams":
        return SimulationParams(
            photon_count=max(16, min(2048, int(self.photon_count))),
            attack=self.attack,
            attack_strength=max(0.0, min(1.0, float(self.attack_strength))),
            channel_noise=max(0.0, min(0.4, float(self.channel_noise))),
            qber_threshold=max(0.01, min(0.5, float(self.qber_threshold))),
            sample_fraction=max(0.05, min(0.6, float(self.sample_fraction))),
            message=self.message,
            seed=self.seed,
        )


@dataclass
class SimulationResult:
    session_id: str
    params: dict[str, Any]
    photons: list[PhotonRecord]
    events: list[dict[str, Any]]
    summary: dict[str, Any]
    final_key: list[int] = field(default_factory=list)
    encrypted: dict[str, Any] | None = None


def binary_entropy(p: float) -> float:
    """Shannon entropy of a biased bit, h2(p)."""
    if p <= 0.0 or p >= 1.0:
        return 0.0
    return -p * math.log2(p) - (1 - p) * math.log2(1 - p)


class BB84Simulator:
    """Single-run BB84 engine. Instantiate, call `run()`, read the result."""

    def __init__(self, params: SimulationParams) -> None:
        self.params = params.normalised()
        self.seed = self.params.seed if self.params.seed is not None else random.randrange(1 << 30)
        self.rng = random.Random(self.seed)
        self.session_id = uuid.uuid4().hex[:16]
        self.events: list[dict[str, Any]] = []
        self.photons: list[PhotonRecord] = []
        self._seq = 0

    # -- event helpers ----------------------------------------------------

    def _emit(self, event_type: str, payload: dict[str, Any]) -> None:
        self.events.append(
            {
                "seq": self._seq,
                "type": event_type,
                "session_id": self.session_id,
                "payload": payload,
            }
        )
        self._seq += 1

    # -- protocol ---------------------------------------------------------

    def run(self) -> SimulationResult:
        p = self.params
        profile = PROFILES[p.attack]

        self._emit(
            "attack_started" if p.attack is not AttackStrategy.NONE else "simulation_started",
            {
                "strategy": p.attack.value,
                "label": profile.label,
                "strength": p.attack_strength,
                "summary": profile.summary,
                "photon_count": p.photon_count,
                "channel_noise": p.channel_noise,
                "seed": self.seed,
            },
        )

        eve_known_indices: list[int] = []
        running_sifted = 0
        running_errors = 0

        for index in range(p.photon_count):
            alice_bit = self.rng.randint(0, 1)
            alice_basis = self.rng.randint(0, 1)
            state = STATE_LABELS[(alice_bit, alice_basis)]

            self._emit(
                "photon_created",
                {
                    "index": index,
                    "bit": alice_bit,
                    "basis": alice_basis,
                    "state": state,
                },
            )
            self._emit("photon_sent", {"index": index, "state": state})

            outcome = intercept(p.attack, p.attack_strength, alice_bit, alice_basis, self.rng)
            if outcome.intercepted:
                self._emit(
                    "photon_intercepted",
                    {
                        "index": index,
                        "strategy": p.attack.value,
                        "eve_basis": outcome.eve_basis,
                        "eve_bit": outcome.eve_bit,
                        "passive": outcome.passive_copy,
                    },
                )

            bob_basis = self.rng.randint(0, 1)

            if outcome.lost:
                bob_bit: int | None = None
                self._emit(
                    "photon_measured",
                    {"index": index, "bob_basis": bob_basis, "bob_bit": None, "lost": True},
                )
            else:
                if bob_basis == outcome.out_basis:
                    bob_bit = outcome.out_bit
                else:
                    bob_bit = self.rng.randint(0, 1)
                # Fibre birefringence + detector dark counts.
                if self.rng.random() < p.channel_noise:
                    bob_bit ^= 1
                self._emit(
                    "photon_measured",
                    {
                        "index": index,
                        "bob_basis": bob_basis,
                        "bob_bit": bob_bit,
                        "lost": False,
                    },
                )

            basis_match = bob_basis == alice_basis
            sifted = basis_match and not outcome.lost
            error = bool(sifted and bob_bit != alice_bit)

            if basis_match:
                self._emit(
                    "basis_matched",
                    {
                        "index": index,
                        "basis": alice_basis,
                        "alice_bit": alice_bit,
                        "bob_bit": bob_bit,
                        "error": error,
                        "lost": outcome.lost,
                    },
                )
            else:
                self._emit(
                    "basis_mismatch",
                    {"index": index, "alice_basis": alice_basis, "bob_basis": bob_basis},
                )

            if sifted:
                running_sifted += 1
                running_errors += int(error)
                if outcome.intercepted and outcome.eve_basis == alice_basis:
                    eve_known_indices.append(index)
                # Stream a live QBER reading every few sifted bits so the SOC
                # gauges and charts move during the run rather than at the end.
                if running_sifted % 8 == 0:
                    self._emit(
                        "qber_updated",
                        {
                            "qber": running_errors / running_sifted,
                            "sifted": running_sifted,
                            "errors": running_errors,
                            "index": index,
                            "final": False,
                        },
                    )

            self.photons.append(
                PhotonRecord(
                    index=index,
                    alice_bit=alice_bit,
                    alice_basis=alice_basis,
                    state=state,
                    bob_basis=bob_basis,
                    bob_bit=bob_bit,
                    eve_intercepted=outcome.intercepted,
                    eve_basis=outcome.eve_basis,
                    eve_bit=outcome.eve_bit,
                    eve_passive=outcome.passive_copy,
                    lost=outcome.lost,
                    basis_match=basis_match,
                    sifted=sifted,
                    error=error,
                    sampled=False,
                )
            )

        return self._post_process(eve_known_indices)

    # -- classical post-processing ----------------------------------------

    def _post_process(self, eve_known_indices: list[int]) -> SimulationResult:
        p = self.params
        profile = PROFILES[p.attack]

        sifted = [ph for ph in self.photons if ph.sifted]
        sifted_len = len(sifted)

        if p.attack is not AttackStrategy.NONE:
            intercepted_count = sum(1 for ph in self.photons if ph.eve_intercepted)
            self._emit(
                "attack_finished",
                {
                    "strategy": p.attack.value,
                    "label": profile.label,
                    "intercepted": intercepted_count,
                    "intercept_rate": intercepted_count / max(1, p.photon_count),
                    "bits_learned": len(eve_known_indices),
                },
            )

        # --- QBER estimation on a publicly sacrificed sample ---------------
        sample_size = max(1, int(sifted_len * p.sample_fraction)) if sifted_len else 0
        sample = self.rng.sample(sifted, sample_size) if sample_size else []
        sample_indices = {ph.index for ph in sample}
        for ph in self.photons:
            if ph.index in sample_indices:
                ph.sampled = True

        sample_errors = sum(1 for ph in sample if ph.error)
        qber = (sample_errors / sample_size) if sample_size else 0.0
        # True error rate across the whole sifted key, for the report.
        true_errors = sum(1 for ph in sifted if ph.error)
        true_qber = (true_errors / sifted_len) if sifted_len else 0.0

        self._emit(
            "qber_updated",
            {
                "qber": qber,
                "true_qber": true_qber,
                "sifted": sifted_len,
                "errors": sample_errors,
                "sample_size": sample_size,
                "threshold": p.qber_threshold,
                "final": True,
            },
        )

        # --- classical channel authentication ------------------------------
        transcript = "".join(str(ph.alice_basis) for ph in self.photons) + self.session_id
        expected_tag = crypto.sign_transcript(transcript)
        if profile.breaks_authentication and p.attack_strength > 0:
            presented_tag = crypto.forged_tag(transcript)
        else:
            presented_tag = expected_tag
        authenticated = crypto.verify_transcript(transcript, presented_tag)

        if authenticated:
            self._emit(
                "authentication_verified",
                {
                    "method": "HMAC-SHA256 over basis-reconciliation transcript",
                    "tag": presented_tag[:32],
                    "peer": "Bob",
                },
            )
        else:
            self._emit(
                "authentication_failed",
                {
                    "reason": (
                        "Authentication tag on the classical channel does not match the "
                        "pre-shared key. A relay is impersonating one of the endpoints."
                    ),
                    "expected": expected_tag[:32],
                    "received": presented_tag[:32],
                },
            )

        # --- error correction + privacy amplification ----------------------
        remaining = [ph for ph in sifted if not ph.sampled]
        raw_key = [ph.alice_bit for ph in remaining]
        remaining_len = len(remaining)

        aborted_reason: str | None = None
        if not authenticated:
            aborted_reason = "authentication_failed"
        elif qber > p.qber_threshold:
            aborted_reason = "qber_above_threshold"
        elif remaining_len == 0:
            aborted_reason = "insufficient_key_material"

        # Cascade-style reconciliation leaks ~1.16 * h2(Q) bits per bit.
        leak_fraction = 1.16 * binary_entropy(qber) if remaining_len else 0.0
        # Eve's information: what she measured directly, plus the Holevo-style
        # bound implied by the observed error rate.
        measured_info = len(eve_known_indices) / max(1, len(sifted))
        eve_info = min(1.0, max(measured_info, binary_entropy(qber)))
        secure_fraction = max(0.0, 1.0 - leak_fraction - eve_info)

        if aborted_reason:
            final_key: list[int] = []
        else:
            final_len = int(remaining_len * secure_fraction)
            final_key = raw_key[:final_len]

        key_rate = len(final_key) / max(1, p.photon_count)

        self._emit(
            "secure_key_updated",
            {
                "length": len(final_key),
                "rate": key_rate,
                "sifted": sifted_len,
                "raw": remaining_len,
                "leak_fraction": leak_fraction,
                "eve_information": eve_info,
                "preview": "".join(str(b) for b in final_key[:64]),
                "aborted": aborted_reason,
            },
        )

        threat_level = self._threat_level(qber, authenticated, eve_info, p.qber_threshold)
        channel_integrity = max(0.0, 1.0 - (qber / max(1e-9, p.qber_threshold)) * 0.6 - eve_info * 0.4)
        if not authenticated:
            channel_integrity = 0.0

        summary = {
            "session_id": self.session_id,
            "seed": self.seed,
            "photon_count": p.photon_count,
            "sifted_length": sifted_len,
            "sample_size": sample_size,
            "qber": qber,
            "true_qber": true_qber,
            "qber_threshold": p.qber_threshold,
            "secure_key_length": len(final_key),
            "secure_key_rate": key_rate,
            "eve_information": eve_info,
            "leak_fraction": leak_fraction,
            "authenticated": authenticated,
            "authentication_tag": presented_tag[:32],
            "channel_integrity": round(channel_integrity, 4),
            "threat_level": threat_level,
            "attack": p.attack.value,
            "attack_label": profile.label,
            "attack_strength": p.attack_strength,
            "channel_noise": p.channel_noise,
            "aborted": aborted_reason,
            "secure": aborted_reason is None,
            "basis_match_rate": sum(1 for ph in self.photons if ph.basis_match)
            / max(1, p.photon_count),
            "photons_lost": sum(1 for ph in self.photons if ph.lost),
            "photons_intercepted": sum(1 for ph in self.photons if ph.eve_intercepted),
        }

        # --- optional message protection -----------------------------------
        encrypted = None
        if p.message and final_key:
            encrypted = crypto.encrypt_message(p.message, final_key, self.session_id)
            encrypted["algorithm"] = "HMAC-SHA256-CTR + encrypt-then-MAC"
        elif p.message:
            encrypted = {
                "blocked": True,
                "reason": aborted_reason or "no_key",
            }

        self._emit("simulation_completed", summary)

        return SimulationResult(
            session_id=self.session_id,
            params={
                "photon_count": p.photon_count,
                "attack": p.attack.value,
                "attack_strength": p.attack_strength,
                "channel_noise": p.channel_noise,
                "qber_threshold": p.qber_threshold,
                "sample_fraction": p.sample_fraction,
                "seed": self.seed,
            },
            photons=self.photons,
            events=self.events,
            summary=summary,
            final_key=final_key,
            encrypted=encrypted,
        )

    @staticmethod
    def _threat_level(
        qber: float, authenticated: bool, eve_info: float, threshold: float
    ) -> str:
        if not authenticated:
            return "critical"
        if qber > threshold:
            return "critical"
        if qber > threshold * 0.6 or eve_info > 0.2:
            return "elevated"
        if qber > threshold * 0.3 or eve_info > 0.05:
            return "guarded"
        return "nominal"


def run_simulation(params: SimulationParams) -> SimulationResult:
    return BB84Simulator(params).run()


def photon_dicts(photons: list[PhotonRecord]) -> list[dict[str, Any]]:
    return [asdict(ph) for ph in photons]


def iter_events(result: SimulationResult) -> Iterator[dict[str, Any]]:
    yield from result.events
