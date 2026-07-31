"""Simulation control and the gated decryption endpoint."""

from __future__ import annotations

from dataclasses import asdict

from fastapi import APIRouter, Depends, HTTPException

from ..quantum.attack_registry import registry
from ..quantum.bb84 import SimulationParams, run_simulation
from ..quantum.crypto import decrypt_message
from ..quantum.pqc_fallback import HybridFallbackError, run_hybrid_pqc_fallback
from ..schemas import (
    AttackProfileOut,
    DecryptRequest,
    DecryptResponse,
    SessionUser,
    SimulationRequest,
    SimulationResponse,
)
from ..security import current_user, require
from ..service import persist_result, record_hybrid_pqc_delivery
from ..store import session_store

router = APIRouter(prefix="/simulation", tags=["simulation"])


@router.get("/attacks", response_model=list[AttackProfileOut])
def attack_catalogue() -> list[AttackProfileOut]:
    return [AttackProfileOut(**item) for item in registry.to_api_catalogue()]


@router.post("/run", response_model=SimulationResponse)
def run(
    body: SimulationRequest, user: SessionUser = Depends(require("simulate"))
) -> SimulationResponse:
    """Execute a full run synchronously and return the whole timeline.

    Used for instant/replay mode; the WebSocket path streams the same events
    with physical pacing.
    """
    params = SimulationParams(
        photon_count=body.photon_count,
        attack=body.attack,
        attack_strength=body.attack_strength,
        channel_noise=body.channel_noise,
        qber_threshold=body.qber_threshold,
        sample_fraction=body.sample_fraction,
        message=body.message,
        seed=body.seed,
    )
    result = run_simulation(params)
    if body.message:
        result.params["_plaintext"] = body.message
    session_store.put(result, operator=user.role)
    if body.persist:
        persist_result(result, operator=user.role)

    return SimulationResponse(
        session_id=result.session_id,
        params={k: v for k, v in result.params.items() if not k.startswith("_")},
        summary=result.summary,
        photons=[asdict(p) for p in result.photons],  # type: ignore[arg-type]
        events=result.events,  # type: ignore[arg-type]
        encrypted=result.encrypted,
        key_preview="".join(str(b) for b in result.final_key[:96]),
    )


@router.get("/session/{session_id}", response_model=SimulationResponse)
def get_session(
    session_id: str, user: SessionUser = Depends(current_user)
) -> SimulationResponse:
    result = session_store.get(session_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Session not in the live cache")
    return SimulationResponse(
        session_id=result.session_id,
        params={k: v for k, v in result.params.items() if not k.startswith("_")},
        summary=result.summary,
        photons=[asdict(p) for p in result.photons],  # type: ignore[arg-type]
        events=result.events,  # type: ignore[arg-type]
        encrypted=result.encrypted,
        key_preview="".join(str(b) for b in result.final_key[:96]),
    )


@router.post("/decrypt", response_model=DecryptResponse)
def decrypt(
    body: DecryptRequest, user: SessionUser = Depends(require("decrypt"))
) -> DecryptResponse:
    """Bob's console. Refuses to open the message unless the channel held.

    The security decision is made server-side: a compromised session never
    returns plaintext, no matter what the client asks for.
    """
    result = session_store.get(body.session_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Session not in the live cache")

    s = result.summary

    if not s["authenticated"]:
        return DecryptResponse(
            allowed=False,
            reason=(
                "Authentication failed — the classical channel is being relayed by a "
                "third party. Session refused before any key material was used."
            ),
            qber=s["qber"],
            qber_threshold=s["qber_threshold"],
            authenticated=False,
            threat_level=s["threat_level"],
        )

    if s["qber"] > s["qber_threshold"]:
        # Reached only when the classical channel is still authenticated
        # (that check happens first, above) -- exactly the condition under
        # which a post-quantum fallback key exchange is still trustworthy.
        if body.use_hybrid_pqc:
            plaintext_source = result.params.get("_plaintext")
            try:
                fallback = run_hybrid_pqc_fallback(plaintext_source, result.session_id)
            except HybridFallbackError as exc:
                return DecryptResponse(
                    allowed=False,
                    reason=str(exc),
                    qber=s["qber"],
                    qber_threshold=s["qber_threshold"],
                    authenticated=True,
                    threat_level=s["threat_level"],
                    quantum_channel_status="compromised",
                )
            record_hybrid_pqc_delivery(result.session_id, fallback)
            return DecryptResponse(
                allowed=True,
                plaintext=fallback["plaintext"],
                reason=(
                    f"QBER {s['qber'] * 100:.2f}% exceeds the {s['qber_threshold'] * 100:.1f}% "
                    "abort threshold -- the quantum channel is compromised and its key "
                    "material discarded. Communication continued via the Hybrid PQC "
                    f"fallback layer ({fallback['security_level']})."
                ),
                qber=s["qber"],
                qber_threshold=s["qber_threshold"],
                authenticated=True,
                threat_level=s["threat_level"],
                key_source=fallback["key_source"],
                quantum_channel_status="compromised",
                pqc_details=fallback,
            )
        return DecryptResponse(
            allowed=False,
            reason=(
                f"QBER {s['qber'] * 100:.2f}% exceeds the {s['qber_threshold'] * 100:.1f}% "
                "abort threshold. An eavesdropper disturbed the channel; the key is "
                "discarded and decryption is blocked. Retry with the Hybrid PQC "
                "fallback layer enabled to continue communication safely."
            ),
            qber=s["qber"],
            qber_threshold=s["qber_threshold"],
            authenticated=True,
            threat_level=s["threat_level"],
            quantum_channel_status="compromised",
        )

    if not result.encrypted or result.encrypted.get("blocked"):
        return DecryptResponse(
            allowed=False,
            reason="No ciphertext was transmitted in this session.",
            qber=s["qber"],
            qber_threshold=s["qber_threshold"],
            authenticated=True,
            threat_level=s["threat_level"],
        )

    if not result.final_key:
        return DecryptResponse(
            allowed=False,
            reason="Privacy amplification left no secure key material.",
            qber=s["qber"],
            qber_threshold=s["qber_threshold"],
            authenticated=True,
            threat_level=s["threat_level"],
        )

    try:
        plaintext = decrypt_message(
            result.encrypted["ciphertext"],
            result.encrypted["nonce"],
            result.encrypted["tag"],
            result.final_key,
            result.session_id,
        )
    except ValueError as exc:
        return DecryptResponse(
            allowed=False,
            reason=f"Integrity check failed: {exc}",
            qber=s["qber"],
            qber_threshold=s["qber_threshold"],
            authenticated=True,
            threat_level=s["threat_level"],
        )

    return DecryptResponse(
        allowed=True,
        plaintext=plaintext,
        qber=s["qber"],
        qber_threshold=s["qber_threshold"],
        authenticated=True,
        threat_level=s["threat_level"],
    )
