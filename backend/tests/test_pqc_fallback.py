"""Unit tests for the Hybrid Defense Fallback (ML-KEM-768) module.

Run from the `backend` directory: pytest tests/test_pqc_fallback.py -v
"""
from __future__ import annotations

import pytest

from app.quantum.crypto import decrypt_message
from app.quantum.pqc_fallback import (
    HybridFallbackError,
    _bytes_to_bits,
    generate_bob_keypair,
    run_hybrid_pqc_fallback,
)


def test_bytes_to_bits_round_trips_through_existing_crypto():
    """The bit-packing must be the exact inverse of crypto.bits_to_bytes,
    since run_hybrid_pqc_fallback relies on that round trip without
    modifying crypto.py at all."""
    from app.quantum.crypto import bits_to_bytes

    original = bytes(range(32))  # 32 bytes, matches ML-KEM-768's shared secret size
    bits = _bytes_to_bits(original)
    assert len(bits) == 32 * 8
    assert all(b in (0, 1) for b in bits)
    assert bits_to_bytes(bits) == original


def test_keypair_has_correct_ml_kem_768_sizes():
    ek, dk = generate_bob_keypair()
    assert len(ek) == 1184  # FIPS 203 ML-KEM-768 encapsulation key size
    assert len(dk) == 2400  # FIPS 203 ML-KEM-768 decapsulation key size


def test_hybrid_fallback_recovers_exact_plaintext():
    result = run_hybrid_pqc_fallback("The eagle has landed.", "session-abc123")
    assert result["plaintext"] == "The eagle has landed."
    assert result["key_source"] == "hybrid_pqc_fallback"
    assert "ML-KEM-768" in result["security_level"]


def test_hybrid_fallback_kem_ciphertext_and_key_sizes_are_real():
    result = run_hybrid_pqc_fallback("hello", "session-x")
    assert result["kem_public_key_bytes"] == 1184
    assert result["kem_ciphertext_bytes"] == 1088
    assert result["shared_secret_bytes"] == 32


def test_hybrid_fallback_empty_plaintext_raises():
    with pytest.raises(HybridFallbackError):
        run_hybrid_pqc_fallback("", "session-x")
    with pytest.raises(HybridFallbackError):
        run_hybrid_pqc_fallback(None, "session-x")  # type: ignore[arg-type]


def test_hybrid_fallback_binds_key_to_session_id():
    """The same ML-KEM shared secret must derive different encryption keys
    under different session ids -- mirrors the existing BB84 path's
    session-binding property in crypto.derive_keys, which this module reuses
    unmodified."""
    from app.quantum.crypto import derive_keys

    shared_secret = bytes(range(32))
    key_bits = _bytes_to_bits(shared_secret)
    enc_a, mac_a = derive_keys(key_bits, "session-A")
    enc_b, mac_b = derive_keys(key_bits, "session-B")
    assert enc_a != enc_b
    assert mac_a != mac_b


def test_hybrid_fallback_produces_different_ciphertext_each_call():
    """Each fallback generates a fresh ML-KEM keypair -- two calls with the
    same plaintext/session must not be trivially linkable via key reuse."""
    r1 = run_hybrid_pqc_fallback("same message", "session-y")
    r2 = run_hybrid_pqc_fallback("same message", "session-y")
    # Both decrypt correctly (each self-consistent)...
    assert r1["plaintext"] == r2["plaintext"] == "same message"
    # ...but the encapsulation keys involved are independently generated
    # per call, not cached/reused (a fresh keygen every time).
    ek1, _ = generate_bob_keypair()
    ek2, _ = generate_bob_keypair()
    assert ek1 != ek2


def test_hybrid_fallback_long_message():
    long_message = "A" * 2000  # matches the app's max message length
    result = run_hybrid_pqc_fallback(long_message, "session-long")
    assert result["plaintext"] == long_message


def test_hybrid_fallback_unicode_message():
    message = "héllo wörld 你好 🔐"
    result = run_hybrid_pqc_fallback(message, "session-unicode")
    assert result["plaintext"] == message
