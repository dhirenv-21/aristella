"""Message protection built on top of the distilled BB84 key.

Standard library only: a HMAC-SHA256 keystream in counter mode for
confidentiality, and HMAC-SHA256 over the ciphertext for integrity
(encrypt-then-MAC). The classical channel is authenticated with a separate
pre-shared secret, which is exactly the assumption BB84 needs and exactly the
thing a man-in-the-middle cannot satisfy.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os

_KEYSTREAM_BLOCK = 32


def bits_to_bytes(bits: list[int]) -> bytes:
    """Pack a bit list MSB-first into bytes, zero-padding the final byte."""
    if not bits:
        return b""
    out = bytearray()
    for i in range(0, len(bits), 8):
        chunk = bits[i : i + 8]
        value = 0
        for bit in chunk:
            value = (value << 1) | (bit & 1)
        value <<= 8 - len(chunk)
        out.append(value)
    return bytes(out)


def derive_keys(key_bits: list[int], session_id: str) -> tuple[bytes, bytes]:
    """Split the quantum key material into an encryption key and a MAC key."""
    material = bits_to_bytes(key_bits) + session_id.encode()
    enc = hashlib.sha256(b"quantumsolve/enc/v1" + material).digest()
    mac = hashlib.sha256(b"quantumsolve/mac/v1" + material).digest()
    return enc, mac


def _keystream(key: bytes, nonce: bytes, length: int) -> bytes:
    """HMAC-SHA256 in counter mode."""
    stream = bytearray()
    counter = 0
    while len(stream) < length:
        block = hmac.new(
            key, nonce + counter.to_bytes(8, "big"), hashlib.sha256
        ).digest()
        stream.extend(block)
        counter += 1
    return bytes(stream[:length])


def encrypt_message(plaintext: str, key_bits: list[int], session_id: str) -> dict:
    """Encrypt-then-MAC a UTF-8 message with the distilled key."""
    enc_key, mac_key = derive_keys(key_bits, session_id)
    nonce = os.urandom(16)
    data = plaintext.encode("utf-8")
    ciphertext = bytes(a ^ b for a, b in zip(data, _keystream(enc_key, nonce, len(data))))
    tag = hmac.new(mac_key, nonce + ciphertext, hashlib.sha256).digest()
    return {
        "ciphertext": base64.b64encode(ciphertext).decode(),
        "nonce": base64.b64encode(nonce).decode(),
        "tag": base64.b64encode(tag).decode(),
        "hex_preview": ciphertext.hex()[:96],
        "length": len(data),
    }


def decrypt_message(
    ciphertext_b64: str,
    nonce_b64: str,
    tag_b64: str,
    key_bits: list[int],
    session_id: str,
) -> str:
    """Verify the tag, then decrypt. Raises ValueError on tamper or wrong key."""
    enc_key, mac_key = derive_keys(key_bits, session_id)
    ciphertext = base64.b64decode(ciphertext_b64)
    nonce = base64.b64decode(nonce_b64)
    tag = base64.b64decode(tag_b64)

    expected = hmac.new(mac_key, nonce + ciphertext, hashlib.sha256).digest()
    if not hmac.compare_digest(expected, tag):
        raise ValueError("Ciphertext integrity check failed")

    plaintext = bytes(
        a ^ b for a, b in zip(ciphertext, _keystream(enc_key, nonce, len(ciphertext)))
    )
    return plaintext.decode("utf-8", errors="replace")


# --- Classical channel authentication -------------------------------------

# Pre-shared between Alice and Bob before the session; Eve never holds it.
_AUTH_SECRET = hashlib.sha256(b"quantumsolve/preshared-auth-key/v1").digest()


def sign_transcript(transcript: str, secret: bytes | None = None) -> str:
    """Wegman-Carter style tag over the public basis-reconciliation transcript."""
    return hmac.new(secret or _AUTH_SECRET, transcript.encode(), hashlib.sha256).hexdigest()


def verify_transcript(transcript: str, tag: str, secret: bytes | None = None) -> bool:
    return hmac.compare_digest(sign_transcript(transcript, secret), tag)


def forged_tag(transcript: str) -> str:
    """What Eve produces when she has to fake a tag she cannot compute."""
    fake_secret = hashlib.sha256(b"eve/best-guess").digest()
    return hmac.new(fake_secret, transcript.encode(), hashlib.sha256).hexdigest()
