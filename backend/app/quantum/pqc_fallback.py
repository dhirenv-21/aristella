"""Hybrid Defense Fallback Mode -- ML-KEM-768 (FIPS 203) post-quantum fallback.

When BB84's QBER exceeds the security threshold, the quantum channel can no
longer be trusted for key material -- but that doesn't have to mean secure
communication stops. This module derives a fresh shared secret via ML-KEM-768
(NIST's standardized, lattice-based post-quantum KEM, ~192-bit classical
security) over the classical channel, and feeds that secret into the
*existing* encrypt-then-MAC scheme in ``crypto.py`` completely unchanged --
nothing about the message cipher itself is new here, only where the key
comes from.

Security scope, deliberately narrow: this fallback is only a valid remedy
when the QUANTUM channel was disturbed (e.g. intercept-resend, detector
blinding, time-shift -- all attacks that show up as excess QBER) while the
CLASSICAL channel's authentication still held. It does NOT apply when
authentication itself failed (an active man-in-the-middle controlling the
classical channel), because in that case the attacker could just as easily
intercept and replace the ML-KEM public key too -- PQC's security assumes an
authenticated channel, exactly like BB84 does. Callers must gate this
fallback on "QBER exceeded, but authenticated" and never on "authentication
failed".

kyber-py is a pure-Python implementation of ML-KEM -- no C build step, so it
installs identically on every laptop without a compiler.
"""

from __future__ import annotations

from kyber_py.ml_kem import ML_KEM_768

from .crypto import decrypt_message, encrypt_message

SECURITY_LEVEL = "ML-KEM-768 (FIPS 203, NIST security category 3, ~192-bit classical)"


class HybridFallbackError(Exception):
    """Raised when the hybrid PQC fallback cannot proceed or fails its own
    internal correctness check. Never silently swallowed by callers."""


def _bytes_to_bits(data: bytes) -> list[int]:
    """Unpack bytes MSB-first into a bit list -- the exact inverse of
    ``crypto.bits_to_bytes``, so the result round-trips through the
    existing key-derivation code with no changes needed there."""
    bits: list[int] = []
    for byte in data:
        for shift in range(7, -1, -1):
            bits.append((byte >> shift) & 1)
    return bits


def generate_bob_keypair() -> tuple[bytes, bytes]:
    """Bob generates an ML-KEM-768 keypair. In a real deployment, the public
    key (``ek``) travels to Alice over the (still-authenticated) classical
    channel; the secret key (``dk``) never leaves Bob."""
    ek, dk = ML_KEM_768.keygen()
    return ek, dk


def run_hybrid_pqc_fallback(plaintext: str, session_id: str) -> dict:
    """Simulate the full hybrid-fallback round trip for one message and
    return everything needed to report on it.

    In a real two-party deployment, Alice would encapsulate against Bob's
    public key and send back only the KEM ciphertext; each side then
    independently derives the same shared secret without it ever crossing
    the wire. This demo performs both roles server-side, since there is no
    live second party in this simulation -- but every cryptographic step is
    the real, unmodified ML-KEM-768 algorithm, not a placeholder.

    Raises
    ------
    HybridFallbackError
        If ``plaintext`` is empty (nothing to protect), or in the
        practically-unreachable case that decapsulation disagrees with the
        encapsulated secret -- kept as a hard guard rather than a silent
        fallback, so a real implementation bug would fail loudly instead of
        quietly serving wrong plaintext.
    """
    if not plaintext:
        raise HybridFallbackError(
            "No message was transmitted in this session to protect via the "
            "hybrid fallback layer."
        )

    ek, dk = generate_bob_keypair()
    shared_secret, kem_ciphertext = ML_KEM_768.encaps(ek)
    recovered_secret = ML_KEM_768.decaps(dk, kem_ciphertext)
    if shared_secret != recovered_secret:
        raise HybridFallbackError(
            "ML-KEM shared secret mismatch during hybrid fallback decapsulation"
        )

    key_bits = _bytes_to_bits(shared_secret)
    encrypted = encrypt_message(plaintext, key_bits, session_id)
    recovered_plaintext = decrypt_message(
        encrypted["ciphertext"], encrypted["nonce"], encrypted["tag"], key_bits, session_id
    )

    return {
        "plaintext": recovered_plaintext,
        "key_source": "hybrid_pqc_fallback",
        "security_level": SECURITY_LEVEL,
        "kem_public_key_bytes": len(ek),
        "kem_ciphertext_bytes": len(kem_ciphertext),
        "shared_secret_bytes": len(shared_secret),
    }
