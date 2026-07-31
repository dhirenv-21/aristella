"""Stepwise BB84 — the Laboratory Mode engine.

`bb84.py` runs the entire protocol in one call and hands back a finished
timeline. That is the right shape for the automatic demo and the wrong shape for
a laboratory: here Alice picks her own bits, toggles each basis by hand, watches
the photons form one at a time, and only then presses transmit. Bob chooses his
own measurement bases. Eve decides photon by photon whether to look.

So this module holds the same physics as a *state machine* rather than a loop.
Every step asserts that the protocol is where it should be, mutates the session,
and returns the events the hub needs to broadcast. Nothing advances without an
explicit call, and no step can be skipped or replayed out of order.

Each participant reads the session through `view(role)`, which redacts what that
role is not yet entitled to know. Bob genuinely cannot see Alice's bases before
reconciliation, and Eve cannot see either — that restriction is not decoration,
it is the thing that makes the protocol mean anything.
"""

from __future__ import annotations

import random
import time
import uuid
from dataclasses import asdict, dataclass, field
from enum import Enum
from typing import Any

from ..config import settings
from . import crypto
from .attacks import DIAGONAL, PROFILES, RECTILINEAR, AttackStrategy, intercept
from .bb84 import STATE_LABELS, binary_entropy

# A laboratory is hand-driven: sixteen photons is a comfortable grid to click
# through, and anything past a few dozen stops being a laboratory.
MIN_PHOTONS = 4
MAX_PHOTONS = 64
DEFAULT_PHOTONS = 16

BASIS_SYMBOL = {RECTILINEAR: "+", DIAGONAL: "×"}


class LabStage(str, Enum):
    """Where the protocol currently stands. Strictly ordered."""

    created = "created"
    message_staged = "message_staged"
    bits_ready = "bits_ready"
    bases_ready = "bases_ready"
    encoded = "encoded"
    in_flight = "in_flight"
    received = "received"
    measured = "measured"
    compared = "compared"
    sampled = "sampled"
    key_ready = "key_ready"
    encrypted = "encrypted"
    delivered = "delivered"
    aborted = "aborted"


STAGE_ORDER: list[LabStage] = [
    LabStage.created,
    LabStage.message_staged,
    LabStage.bits_ready,
    LabStage.bases_ready,
    LabStage.encoded,
    LabStage.in_flight,
    LabStage.received,
    LabStage.measured,
    LabStage.compared,
    LabStage.sampled,
    LabStage.key_ready,
    LabStage.encrypted,
    LabStage.delivered,
]


class LabError(Exception):
    """A step was attempted that the protocol does not permit right now."""

    def __init__(self, message: str, code: str = "invalid_step") -> None:
        super().__init__(message)
        self.message = message
        self.code = code


@dataclass
class LabPhoton:
    """One photon's complete life, filled in as the protocol progresses."""

    index: int
    alice_bit: int
    alice_basis: int
    state: str = ""

    # What actually leaves Eve's segment of the fibre heading for Bob. Distinct
    # from Alice's preparation precisely because interception can change it.
    channel_bit: int | None = None
    channel_basis: int | None = None

    eve_intercepted: bool = False
    eve_basis: int | None = None
    eve_bit: int | None = None
    eve_passive: bool = False
    lost: bool = False

    bob_basis: int | None = None
    bob_bit: int | None = None

    basis_match: bool = False
    sifted: bool = False
    error: bool = False
    sampled: bool = False


@dataclass
class LabParams:
    photon_count: int = DEFAULT_PHOTONS
    channel_noise: float = 0.0
    qber_threshold: float = settings.qber_threshold
    sample_fraction: float = settings.sample_fraction
    attack: AttackStrategy = AttackStrategy.NONE
    attack_strength: float = 1.0
    # When true, the channel stalls after launch until Eve has ruled on every
    # photon herself instead of the attack profile ruling for her.
    eve_manual: bool = False

    def normalised(self) -> "LabParams":
        return LabParams(
            photon_count=max(MIN_PHOTONS, min(MAX_PHOTONS, int(self.photon_count))),
            channel_noise=max(0.0, min(0.4, float(self.channel_noise))),
            qber_threshold=max(0.01, min(0.5, float(self.qber_threshold))),
            sample_fraction=max(0.05, min(0.6, float(self.sample_fraction))),
            attack=self.attack,
            attack_strength=max(0.0, min(1.0, float(self.attack_strength))),
            eve_manual=bool(self.eve_manual),
        )


class LabSession:
    """A hand-driven BB84 run. One instance per laboratory session."""

    def __init__(self, params: LabParams, owner: str = "alice", seed: int | None = None) -> None:
        self.id = uuid.uuid4().hex[:12]
        self.params = params.normalised()
        self.owner = owner
        self.seed = seed if seed is not None else random.randrange(1 << 30)
        self.rng = random.Random(self.seed)
        self.created_at = time.time()

        self.stage: LabStage = LabStage.created
        self.photons: list[LabPhoton] = []
        self.plaintext: str = ""

        # Bob's answer to the incoming transmission. `None` means he has not
        # been asked yet; establishing a channel is a two-party decision, and
        # the protocol should not proceed on Alice's say-so alone.
        self.bob_accepted: bool | None = None

        # Set while manual Eve still owes the channel her decisions.
        self.awaiting_eve: bool = False
        self.eve_joined: bool = False

        # Filled in from `sample()` onward.
        self.sifted_indices: list[int] = []
        self.sample_indices: list[int] = []
        self.qber: float | None = None
        self.true_qber: float | None = None
        self.authenticated: bool | None = None
        self.auth_tag: str = ""
        self.aborted_reason: str | None = None

        self.final_key: list[int] = []
        self.leak_fraction: float = 0.0
        self.eve_information: float = 0.0
        self.encrypted: dict[str, Any] | None = None
        self.decryption: dict[str, Any] | None = None

        self.history: list[dict[str, Any]] = []
        self._seq = 0

    # -- stage plumbing ----------------------------------------------------

    @property
    def stage_index(self) -> int:
        if self.stage is LabStage.aborted:
            return len(STAGE_ORDER)
        return STAGE_ORDER.index(self.stage)

    def _require(self, *allowed: LabStage) -> None:
        if self.stage not in allowed:
            expected = ", ".join(s.value for s in allowed)
            raise LabError(
                f"Protocol is at '{self.stage.value}'; this step needs {expected}.",
                code="out_of_order",
            )

    def _advance(self, stage: LabStage) -> None:
        self.stage = stage

    def _event(self, event_type: str, payload: dict[str, Any]) -> dict[str, Any]:
        event = {
            "seq": self._seq,
            "type": event_type,
            "session_id": self.id,
            "stage": self.stage.value,
            "at": time.time(),
            "payload": payload,
        }
        self._seq += 1
        self.history.append(event)
        return event

    # -- step 1: the reason any of this happens ----------------------------

    def stage_message(self, plaintext: str) -> list[dict[str, Any]]:
        """Alice writes what she wants to say. The protocol exists to protect it."""
        self._require(LabStage.created, LabStage.message_staged)
        text = plaintext.strip()
        if not text:
            raise LabError("Write a message first — BB84 exists to protect one.", "empty_message")
        self.plaintext = text[:2000]
        self._advance(LabStage.message_staged)
        return [
            self._event(
                "lab_message_staged",
                {"length": len(self.plaintext), "preview": self.plaintext[:64]},
            )
        ]

    # -- step 2: random bits -----------------------------------------------

    def set_bits(self, bits: list[int] | None = None) -> list[dict[str, Any]]:
        """Alice's raw bit string, either generated or typed in by hand.

        Editable right up until transmission. Changing the bits invalidates the
        bases chosen for them, so the protocol drops back a step rather than let
        a half-edited grid reach the fibre.
        """
        self._require(
            LabStage.message_staged,
            LabStage.bits_ready,
            LabStage.bases_ready,
            LabStage.encoded,
        )
        n = self.params.photon_count

        if bits is None:
            values = [self.rng.randint(0, 1) for _ in range(n)]
            source = "auto"
        else:
            if len(bits) != n:
                raise LabError(
                    f"Expected {n} bits, received {len(bits)}.", "length_mismatch"
                )
            if any(b not in (0, 1) for b in bits):
                raise LabError("Bits must be 0 or 1.", "invalid_bit")
            values = list(bits)
            source = "manual"

        self.photons = [
            LabPhoton(index=i, alice_bit=b, alice_basis=-1) for i, b in enumerate(values)
        ]
        self._advance(LabStage.bits_ready)
        return [
            self._event(
                "lab_bits_generated",
                {"source": source, "count": n, "bits": values},
            )
        ]

    # -- step 3: bases ------------------------------------------------------

    def set_bases(self, bases: list[int] | None = None) -> list[dict[str, Any]]:
        """A polarisation basis per photon: 0 = rectilinear (+), 1 = diagonal (×)."""
        self._require(LabStage.bits_ready, LabStage.bases_ready, LabStage.encoded)
        n = self.params.photon_count

        if bases is None:
            values = [self.rng.randint(0, 1) for _ in range(n)]
            source = "auto"
        else:
            if len(bases) != n:
                raise LabError(
                    f"Expected {n} bases, received {len(bases)}.", "length_mismatch"
                )
            if any(b not in (RECTILINEAR, DIAGONAL) for b in bases):
                raise LabError("Bases must be 0 (+) or 1 (×).", "invalid_basis")
            values = list(bases)
            source = "manual"

        for photon, basis in zip(self.photons, values):
            photon.alice_basis = basis
        self._advance(LabStage.bases_ready)
        return [
            self._event(
                "lab_bases_selected",
                {"source": source, "count": n, "bases": values},
            )
        ]

    # -- step 4: encoding ---------------------------------------------------

    def encode(self) -> list[dict[str, Any]]:
        """Collapse each (bit, basis) pair into one of the four BB84 states."""
        self._require(LabStage.bases_ready)
        for photon in self.photons:
            photon.state = STATE_LABELS[(photon.alice_bit, photon.alice_basis)]
        self._advance(LabStage.encoded)
        return [
            self._event(
                "lab_photons_encoded",
                {
                    "photons": [
                        {
                            "index": p.index,
                            "state": p.state,
                            "basis": p.alice_basis,
                            "bit": p.alice_bit,
                        }
                        for p in self.photons
                    ]
                },
            )
        ]

    # -- step 5: transmission ----------------------------------------------

    def transmit(self) -> list[dict[str, Any]]:
        """Launch the queue into the fibre.

        With an automatic adversary the channel resolves immediately. With a
        manual Eve the photons hang in flight until she has ruled on each one,
        which is what lets her window be a real participant rather than a switch.
        """
        self._require(LabStage.encoded)
        self._advance(LabStage.in_flight)
        events = [
            self._event(
                "lab_photons_sent",
                {
                    "count": len(self.photons),
                    "manual_eve": self.params.eve_manual,
                    "attack": self.params.attack.value,
                },
            )
        ]

        if self.params.eve_manual:
            self.awaiting_eve = True
            events.append(
                self._event(
                    "lab_awaiting_eve",
                    {"count": len(self.photons)},
                )
            )
            return events

        for photon in self.photons:
            outcome = intercept(
                self.params.attack,
                self.params.attack_strength,
                photon.alice_bit,
                photon.alice_basis,
                self.rng,
            )
            photon.channel_bit = outcome.out_bit
            photon.channel_basis = outcome.out_basis
            photon.eve_intercepted = outcome.intercepted
            photon.eve_basis = outcome.eve_basis
            photon.eve_bit = outcome.eve_bit
            photon.eve_passive = outcome.passive_copy
            photon.lost = outcome.lost

        self._advance(LabStage.received)
        events.append(self._event("lab_photons_received", self._channel_summary()))
        return events

    def eve_decide(self, decisions: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Eve's own hand on the fibre: one ruling per photon.

        Each decision is `{index, intercept: bool, basis?: 0|1}`. When she looks,
        she measures in the basis she picked and resends what she saw — in *her*
        basis, not Alice's. That resend is the whole reason interception is loud:
        when she guesses wrong she rewrites the photon into the wrong basis, and
        half of those rewrites reach Bob as an error.
        """
        self._require(LabStage.in_flight)
        if not self.awaiting_eve:
            raise LabError("This channel is not waiting on Eve.", "not_awaiting_eve")

        by_index = {int(d["index"]): d for d in decisions}
        missing = [p.index for p in self.photons if p.index not in by_index]
        if missing:
            raise LabError(
                f"{len(missing)} photon(s) still awaiting a decision.", "incomplete_decisions"
            )

        intercepted = 0
        for photon in self.photons:
            decision = by_index[photon.index]
            if not decision.get("intercept"):
                photon.channel_bit = photon.alice_bit
                photon.channel_basis = photon.alice_basis
                continue

            basis = int(decision.get("basis", RECTILINEAR))
            if basis not in (RECTILINEAR, DIAGONAL):
                raise LabError("Eve's basis must be 0 (+) or 1 (×).", "invalid_basis")

            # Right basis, deterministic outcome. Wrong basis, a coin flip.
            eve_bit = (
                photon.alice_bit
                if basis == photon.alice_basis
                else self.rng.randint(0, 1)
            )
            photon.eve_intercepted = True
            photon.eve_basis = basis
            photon.eve_bit = eve_bit
            photon.channel_bit = eve_bit
            photon.channel_basis = basis
            intercepted += 1

        self.awaiting_eve = False
        self._advance(LabStage.received)
        return [
            self._event(
                "lab_eve_intercepted",
                {
                    "intercepted": intercepted,
                    "total": len(self.photons),
                    "rate": intercepted / max(1, len(self.photons)),
                },
            ),
            self._event("lab_photons_received", self._channel_summary()),
        ]

    def _channel_summary(self) -> dict[str, Any]:
        return {
            "count": len(self.photons),
            "intercepted": sum(1 for p in self.photons if p.eve_intercepted),
            "lost": sum(1 for p in self.photons if p.lost),
        }

    # -- step 6: measurement ------------------------------------------------

    def respond(self, accept: bool) -> list[dict[str, Any]]:
        """Bob answers the incoming transmission.

        He is a participant, not a destination. Refusing is a real outcome —
        the photons were still sent and still measured by anyone on the line,
        but no key comes out of it.
        """
        self._require(LabStage.in_flight, LabStage.received)
        self.bob_accepted = bool(accept)
        if not accept:
            self.aborted_reason = "receiver_declined"
            self._advance(LabStage.aborted)
            return [self._event("lab_transmission_declined", {"by": "bob"})]
        return [self._event("lab_transmission_accepted", {"by": "bob"})]

    def measure(self, bases: list[int] | None = None) -> list[dict[str, Any]]:
        """Bob picks a basis per photon and reads his detector."""
        self._require(LabStage.received)
        if self.bob_accepted is False:
            raise LabError("Bob declined this transmission.", "declined")
        n = self.params.photon_count

        if bases is None:
            values = [self.rng.randint(0, 1) for _ in range(n)]
            source = "auto"
        else:
            if len(bases) != n:
                raise LabError(
                    f"Expected {n} bases, received {len(bases)}.", "length_mismatch"
                )
            if any(b not in (RECTILINEAR, DIAGONAL) for b in bases):
                raise LabError("Bases must be 0 (+) or 1 (×).", "invalid_basis")
            values = list(bases)
            source = "manual"

        for photon, basis in zip(self.photons, values):
            photon.bob_basis = basis
            if photon.lost:
                photon.bob_bit = None
                continue
            # Matching the arriving polarisation reads it faithfully; anything
            # else projects onto an unrelated axis and lands at random.
            if basis == photon.channel_basis:
                bit = photon.channel_bit
            else:
                bit = self.rng.randint(0, 1)
            # Fibre birefringence and detector dark counts, applied last.
            if self.rng.random() < self.params.channel_noise:
                bit ^= 1
            photon.bob_bit = bit

        self._advance(LabStage.measured)
        return [
            self._event(
                "lab_measurement_complete",
                {
                    "source": source,
                    "bases": values,
                    "detected": sum(1 for p in self.photons if p.bob_bit is not None),
                },
            )
        ]

    # -- step 7: basis reconciliation --------------------------------------

    def compare(self) -> list[dict[str, Any]]:
        """The public conversation: bases only, never bits.

        Positions where the two bases agree survive into the sifted key. The rest
        are discarded — and announcing them costs nothing, because a basis
        without its bit tells an eavesdropper nothing she can use.
        """
        self._require(LabStage.measured)
        rows: list[dict[str, Any]] = []
        for photon in self.photons:
            photon.basis_match = photon.bob_basis == photon.alice_basis
            photon.sifted = photon.basis_match and not photon.lost
            photon.error = bool(photon.sifted and photon.bob_bit != photon.alice_bit)
            rows.append(
                {
                    "index": photon.index,
                    "alice_basis": photon.alice_basis,
                    "bob_basis": photon.bob_basis,
                    "match": photon.basis_match,
                    "kept": photon.sifted,
                    "lost": photon.lost,
                }
            )

        self.sifted_indices = [p.index for p in self.photons if p.sifted]
        self._advance(LabStage.compared)
        return [
            self._event(
                "lab_basis_compared",
                {
                    "rows": rows,
                    "kept": len(self.sifted_indices),
                    "discarded": len(self.photons) - len(self.sifted_indices),
                    "match_rate": len(self.sifted_indices) / max(1, len(self.photons)),
                },
            )
        ]

    # -- step 8: QBER on a sacrificed sample -------------------------------

    def sample(self, fraction: float | None = None) -> list[dict[str, Any]]:
        """Spend part of the sifted key to measure how badly the channel lied.

        The sampled bits are announced in the clear, so they are burned: they can
        never be key material again. That cost is the price of knowing whether
        anyone was listening.
        """
        self._require(LabStage.compared)
        if not self.sifted_indices:
            raise LabError(
                "No sifted bits survived — nothing to sample.", "empty_sifted_key"
            )

        frac = self.params.sample_fraction if fraction is None else fraction
        frac = max(0.05, min(0.6, float(frac)))
        self.params.sample_fraction = frac

        size = max(1, int(len(self.sifted_indices) * frac))
        chosen = self.rng.sample(self.sifted_indices, size)
        self.sample_indices = sorted(chosen)
        by_index = {p.index: p for p in self.photons}
        for index in self.sample_indices:
            by_index[index].sampled = True

        rows = [
            {
                "index": i,
                "alice_bit": by_index[i].alice_bit,
                "bob_bit": by_index[i].bob_bit,
                "error": by_index[i].error,
            }
            for i in self.sample_indices
        ]
        errors = sum(1 for r in rows if r["error"])
        self.qber = errors / size

        sifted = [by_index[i] for i in self.sifted_indices]
        self.true_qber = sum(1 for p in sifted if p.error) / len(sifted)

        # Classical-channel authentication. A relay can reproduce perfect quantum
        # statistics but cannot forge a tag keyed on a secret it never held.
        transcript = "".join(str(p.alice_basis) for p in self.photons) + self.id
        expected = crypto.sign_transcript(transcript)
        profile = PROFILES[self.params.attack]
        presented = (
            crypto.forged_tag(transcript)
            if profile.breaks_authentication and self.params.attack_strength > 0
            else expected
        )
        self.authenticated = crypto.verify_transcript(transcript, presented)
        self.auth_tag = presented[:32]

        if not self.authenticated:
            self.aborted_reason = "authentication_failed"
        elif self.qber > self.params.qber_threshold:
            self.aborted_reason = "qber_above_threshold"
        else:
            self.aborted_reason = None

        self._advance(LabStage.sampled)
        return [
            self._event(
                "lab_qber_measured",
                {
                    "rows": rows,
                    "sample_size": size,
                    "errors": errors,
                    "qber": self.qber,
                    "true_qber": self.true_qber,
                    "threshold": self.params.qber_threshold,
                    "authenticated": self.authenticated,
                    "auth_tag": self.auth_tag,
                    "secure": self.aborted_reason is None,
                    "aborted": self.aborted_reason,
                },
            )
        ]

    # -- step 9: distillation ----------------------------------------------

    def amplify(self) -> list[dict[str, Any]]:
        """Error correction accounting, then privacy amplification.

        Reconciliation leaks roughly 1.16·h₂(Q) bits per bit to anyone reading
        the public channel; Eve's own measurements add to that. Hashing the
        remainder down by exactly that much is what turns a key she partly knows
        into one she does not know at all.
        """
        self._require(LabStage.sampled)
        if self.aborted_reason:
            raise LabError(
                "This channel is compromised — restart the protocol or accept the loss.",
                "channel_compromised",
            )

        by_index = {p.index: p for p in self.photons}
        remaining = [by_index[i] for i in self.sifted_indices if not by_index[i].sampled]
        raw_key = [p.alice_bit for p in remaining]
        if not raw_key:
            self.aborted_reason = "insufficient_key_material"
            raise LabError(
                "The sample consumed every sifted bit — no key material left.",
                "insufficient_key_material",
            )

        qber = self.qber or 0.0
        self.leak_fraction = 1.16 * binary_entropy(qber)
        known = sum(
            1
            for p in self.photons
            if p.sifted and p.eve_intercepted and p.eve_basis == p.alice_basis
        )
        measured_info = known / max(1, len(self.sifted_indices))
        self.eve_information = min(1.0, max(measured_info, binary_entropy(qber)))

        secure_fraction = max(0.0, 1.0 - self.leak_fraction - self.eve_information)
        self.final_key = raw_key[: int(len(raw_key) * secure_fraction)]

        if not self.final_key:
            self.aborted_reason = "insufficient_key_material"
            raise LabError(
                "Privacy amplification consumed the whole key — Eve knew too much.",
                "insufficient_key_material",
            )

        self._advance(LabStage.key_ready)
        return [
            self._event(
                "lab_key_distilled",
                {
                    "raw_length": len(raw_key),
                    "final_length": len(self.final_key),
                    "leak_fraction": self.leak_fraction,
                    "eve_information": self.eve_information,
                    "secure_fraction": secure_fraction,
                    "preview": "".join(str(b) for b in self.final_key[:64]),
                },
            )
        ]

    # -- step 10: the message finally moves --------------------------------

    def encrypt(self) -> list[dict[str, Any]]:
        self._require(LabStage.key_ready)
        if not self.plaintext:
            raise LabError("No message staged.", "empty_message")
        self.encrypted = crypto.encrypt_message(self.plaintext, self.final_key, self.id)
        self.encrypted["algorithm"] = "HMAC-SHA256-CTR + encrypt-then-MAC"
        self._advance(LabStage.encrypted)
        return [
            self._event(
                "lab_message_encrypted",
                {
                    "length": self.encrypted["length"],
                    "hex_preview": self.encrypted["hex_preview"],
                    "key_length": len(self.final_key),
                },
            )
        ]

    def decrypt(self) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        """Bob's console. The refusal is decided here, not in the browser."""
        self._require(LabStage.encrypted, LabStage.delivered)

        def refuse(reason: str) -> tuple[dict[str, Any], list[dict[str, Any]]]:
            result = {
                "allowed": False,
                "plaintext": None,
                "reason": reason,
                "qber": self.qber or 0.0,
                "qber_threshold": self.params.qber_threshold,
                "authenticated": bool(self.authenticated),
            }
            self.decryption = result
            return result, [self._event("lab_decryption_refused", {"reason": reason})]

        if not self.authenticated:
            return refuse(
                "Authentication failed — the classical channel is being relayed by a "
                "third party. Session refused before any key material was used."
            )
        if self.aborted_reason == "qber_above_threshold":
            return refuse(
                f"QBER {(self.qber or 0) * 100:.2f}% exceeds the "
                f"{self.params.qber_threshold * 100:.1f}% abort threshold."
            )
        if not self.encrypted or not self.final_key:
            return refuse("No ciphertext or no key material in this session.")

        try:
            plaintext = crypto.decrypt_message(
                self.encrypted["ciphertext"],
                self.encrypted["nonce"],
                self.encrypted["tag"],
                self.final_key,
                self.id,
            )
        except ValueError as exc:
            return refuse(f"Integrity check failed: {exc}")

        result = {
            "allowed": True,
            "plaintext": plaintext,
            "reason": None,
            "qber": self.qber or 0.0,
            "qber_threshold": self.params.qber_threshold,
            "authenticated": True,
        }
        self.decryption = result
        self._advance(LabStage.delivered)
        return result, [
            self._event(
                "lab_message_decrypted",
                {"length": len(plaintext), "preview": plaintext[:64]},
            )
        ]

    # -- restart ------------------------------------------------------------

    def restart(self, keep_message: bool = True) -> list[dict[str, Any]]:
        """Throw the run away and go again. The message survives; nothing else does."""
        message = self.plaintext if keep_message else ""
        self.photons = []
        self.awaiting_eve = False
        self.bob_accepted = None
        self.sifted_indices = []
        self.sample_indices = []
        self.qber = None
        self.true_qber = None
        self.authenticated = None
        self.auth_tag = ""
        self.aborted_reason = None
        self.final_key = []
        self.leak_fraction = 0.0
        self.eve_information = 0.0
        self.encrypted = None
        self.decryption = None
        self.plaintext = message
        self.stage = LabStage.message_staged if message else LabStage.created
        return [self._event("lab_restarted", {"kept_message": bool(message)})]

    # -- reading the session ------------------------------------------------

    def summary(self) -> dict[str, Any]:
        return {
            "session_id": self.id,
            "seed": self.seed,
            "stage": self.stage.value,
            "stage_index": self.stage_index,
            "photon_count": self.params.photon_count,
            "sifted_length": len(self.sifted_indices),
            "sample_size": len(self.sample_indices),
            "qber": self.qber,
            "true_qber": self.true_qber,
            "qber_threshold": self.params.qber_threshold,
            "secure_key_length": len(self.final_key),
            "secure_key_rate": len(self.final_key) / max(1, self.params.photon_count),
            "leak_fraction": self.leak_fraction,
            "eve_information": self.eve_information,
            "authenticated": self.authenticated,
            "authentication_tag": self.auth_tag,
            "attack": self.params.attack.value,
            "attack_strength": self.params.attack_strength,
            "channel_noise": self.params.channel_noise,
            "eve_manual": self.params.eve_manual,
            "aborted": self.aborted_reason,
            "secure": self.stage_index >= STAGE_ORDER.index(LabStage.sampled)
            and self.aborted_reason is None,
            "photons_intercepted": sum(1 for p in self.photons if p.eve_intercepted),
            "photons_lost": sum(1 for p in self.photons if p.lost),
        }

    def view(self, role: str) -> dict[str, Any]:
        """The session as one participant is entitled to see it.

        Redaction is not cosmetic. Before reconciliation, Bob has no legitimate
        way to know Alice's bases, and Eve has no legitimate way to know either
        side's. Serving the full state to every window would quietly delete the
        problem BB84 solves.
        """
        public_bases = self.stage_index >= STAGE_ORDER.index(LabStage.compared)
        revealed = set(self.sample_indices)
        # The observer is a spectator outside the protocol, watching the whole
        # bench at once — the one role that is allowed to see both hands.
        omniscient = role == "observer"

        photons: list[dict[str, Any]] = []
        for p in self.photons:
            row: dict[str, Any] = {
                "index": p.index,
                "basis_match": p.basis_match if public_bases else None,
                "sifted": p.sifted if public_bases else None,
                "sampled": p.sampled,
                "lost": p.lost,
                # Errors are only knowable where the bits were publicly compared.
                "error": p.error if (omniscient or p.index in revealed) else None,
            }

            sees_alice = omniscient or role == "alice"
            row["alice_bit"] = (
                p.alice_bit if (sees_alice or p.index in revealed) else None
            )
            row["alice_basis"] = (
                p.alice_basis if (sees_alice or public_bases) else None
            )
            row["state"] = p.state if sees_alice else None

            sees_bob = omniscient or role == "bob"
            row["bob_bit"] = p.bob_bit if (sees_bob or p.index in revealed) else None
            row["bob_basis"] = p.bob_basis if (sees_bob or public_bases) else None

            sees_eve = omniscient or role == "eve"
            row["eve_intercepted"] = p.eve_intercepted if sees_eve else None
            row["eve_basis"] = p.eve_basis if sees_eve else None
            row["eve_bit"] = p.eve_bit if sees_eve else None
            row["eve_passive"] = p.eve_passive if sees_eve else None

            photons.append(row)

        sees_plaintext = role in ("alice", "observer")
        decryption = self.decryption
        if decryption and not (role in ("bob", "observer")):
            # Only Bob's console (and the spectator) recovers the plaintext.
            decryption = {**decryption, "plaintext": None}

        return {
            "session_id": self.id,
            "role": role,
            "stage": self.stage.value,
            "stage_index": self.stage_index,
            "stages": [s.value for s in STAGE_ORDER],
            "params": {
                "photon_count": self.params.photon_count,
                "channel_noise": self.params.channel_noise,
                "qber_threshold": self.params.qber_threshold,
                "sample_fraction": self.params.sample_fraction,
                "attack": self.params.attack.value,
                "attack_strength": self.params.attack_strength,
                "eve_manual": self.params.eve_manual,
            },
            "awaiting_eve": self.awaiting_eve,
            "bob_accepted": self.bob_accepted,
            "message": self.plaintext if sees_plaintext else None,
            "message_staged": bool(self.plaintext),
            "photons": photons,
            "sifted_indices": self.sifted_indices if public_bases else [],
            "sample_indices": self.sample_indices,
            "qber": self.qber,
            "true_qber": self.true_qber if omniscient else None,
            "authenticated": self.authenticated,
            "aborted": self.aborted_reason,
            "key_preview": "".join(str(b) for b in self.final_key[:64])
            if role in ("alice", "bob", "observer")
            else "",
            "key_length": len(self.final_key),
            "encrypted": self.encrypted,
            "decryption": decryption,
            "summary": self.summary(),
        }

    def photon_dicts(self) -> list[dict[str, Any]]:
        return [asdict(p) for p in self.photons]


@dataclass
class LabStore:
    """Live laboratory sessions, newest kept, oldest evicted."""

    capacity: int = 32
    _items: dict[str, LabSession] = field(default_factory=dict)

    def put(self, session: LabSession) -> LabSession:
        self._items[session.id] = session
        while len(self._items) > self.capacity:
            oldest = min(self._items.values(), key=lambda s: s.created_at)
            self._items.pop(oldest.id, None)
        return session

    def get(self, session_id: str) -> LabSession | None:
        return self._items.get(session_id)

    def require(self, session_id: str) -> LabSession:
        session = self.get(session_id)
        if session is None:
            raise LabError("No such laboratory session.", "not_found")
        return session


lab_store = LabStore()


def basis_symbol(basis: int | None) -> str:
    """`+` or `×` for logs and reports; `?` while a basis is still unchosen."""
    return BASIS_SYMBOL.get(basis, "?") if basis is not None else "?"
