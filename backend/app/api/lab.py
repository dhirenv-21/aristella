"""Laboratory Mode — one endpoint per hand-driven protocol step.

The automatic path (`/api/simulation/run`) takes parameters and returns a
finished protocol. This one does the opposite: it holds a session open and lets
the participants walk it forward a step at a time, refusing anything out of
order. Guards mirror the roles — Alice prepares and transmits, Bob measures and
decrypts, Eve rules on the fibre, and reconciliation is a joint classical step
either endpoint may drive.

Every step broadcasts its events, so the other stations see the protocol move
without polling.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from ..quantum.lab import LabError, LabParams, LabSession, lab_store
from ..schemas import (
    LabBasesRequest,
    LabBitsRequest,
    LabCreateRequest,
    LabEveRequest,
    LabMessageRequest,
    LabRespondRequest,
    LabRestartRequest,
    LabSampleRequest,
    LabStepResponse,
    LabView,
    SessionUser,
)
from ..security import current_user, require
from ..sessions import registry
from ..ws.manager import DEFAULT_ROOM, hub

router = APIRouter(prefix="/lab", tags=["laboratory"])


def _fail(exc: LabError) -> HTTPException:
    """A refused step is a conflict with protocol state, not a bad request."""
    status = 404 if exc.code == "not_found" else 409
    return HTTPException(status_code=status, detail={"code": exc.code, "message": exc.message})


def _session(session_id: str) -> LabSession:
    try:
        return lab_store.require(session_id)
    except LabError as exc:
        raise _fail(exc) from exc


async def _step(
    session: LabSession, user: SessionUser, produce
) -> LabStepResponse:
    """Run one protocol step, broadcast what it produced, return the new view."""
    try:
        events = produce()
    except LabError as exc:
        raise _fail(exc) from exc

    # Scoped to the caller's session so four benches can run at once without
    # Alice's transmission animating on somebody else's Bob.
    room = user.session_id or DEFAULT_ROOM
    for event in events:
        await hub.broadcast(
            event["type"], {**event["payload"], **_envelope(event, user)}, room=room
        )

    return LabStepResponse(
        view=LabView(**session.view(user.role)),
        events=events,
    )


def _envelope(event: dict[str, Any], user: SessionUser) -> dict[str, Any]:
    return {
        "seq": event["seq"],
        "lab_session_id": event["session_id"],
        "stage": event["stage"],
        "actor": user.role,
    }


# -- session lifecycle -------------------------------------------------------


@router.post("/create", response_model=LabView)
async def create(
    body: LabCreateRequest, user: SessionUser = Depends(require("compose"))
) -> LabView:
    session = lab_store.put(
        LabSession(
            LabParams(
                photon_count=body.photon_count,
                channel_noise=body.channel_noise,
                qber_threshold=body.qber_threshold,
                sample_fraction=body.sample_fraction,
                attack=body.attack,
                attack_strength=body.attack_strength,
                eve_manual=body.eve_manual,
            ),
            owner=user.role,
            seed=body.seed,
        )
    )
    # Attach the run to the communication session so a window that joins later
    # can find it without anyone reading a code aloud.
    comms = registry.get(user.session_id or "")
    if comms is not None:
        comms.lab_session_id = session.id
        comms.touch()

    await hub.broadcast(
        "lab_session_created",
        {
            "lab_session_id": session.id,
            "actor": user.role,
            "params": session.view(user.role)["params"],
        },
        room=user.session_id or DEFAULT_ROOM,
    )
    return LabView(**session.view(user.role))


@router.get("/{session_id}", response_model=LabView)
def read(session_id: str, user: SessionUser = Depends(current_user)) -> LabView:
    """The session, redacted to what this station is entitled to know."""
    return LabView(**_session(session_id).view(user.role))


@router.post("/{session_id}/restart", response_model=LabStepResponse)
async def restart(
    session_id: str,
    body: LabRestartRequest,
    user: SessionUser = Depends(require("compose")),
) -> LabStepResponse:
    session = _session(session_id)
    return await _step(session, user, lambda: session.restart(body.keep_message))


# -- Alice's steps -----------------------------------------------------------


@router.post("/{session_id}/message", response_model=LabStepResponse)
async def stage_message(
    session_id: str,
    body: LabMessageRequest,
    user: SessionUser = Depends(require("compose")),
) -> LabStepResponse:
    session = _session(session_id)
    return await _step(session, user, lambda: session.stage_message(body.text))


@router.post("/{session_id}/bits", response_model=LabStepResponse)
async def set_bits(
    session_id: str,
    body: LabBitsRequest,
    user: SessionUser = Depends(require("compose")),
) -> LabStepResponse:
    session = _session(session_id)
    bits = body.bits if body.mode == "manual" else None
    if body.mode == "manual" and bits is None:
        raise HTTPException(
            status_code=422,
            detail={"code": "missing_bits", "message": "Manual mode needs a bit string."},
        )
    return await _step(session, user, lambda: session.set_bits(bits))


@router.post("/{session_id}/bases", response_model=LabStepResponse)
async def set_bases(
    session_id: str,
    body: LabBasesRequest,
    user: SessionUser = Depends(require("compose")),
) -> LabStepResponse:
    session = _session(session_id)
    bases = body.bases if body.mode == "manual" else None
    if body.mode == "manual" and bases is None:
        raise HTTPException(
            status_code=422,
            detail={"code": "missing_bases", "message": "Manual mode needs a basis list."},
        )
    return await _step(session, user, lambda: session.set_bases(bases))


@router.post("/{session_id}/encode", response_model=LabStepResponse)
async def encode(
    session_id: str, user: SessionUser = Depends(require("compose"))
) -> LabStepResponse:
    session = _session(session_id)
    return await _step(session, user, session.encode)


@router.post("/{session_id}/transmit", response_model=LabStepResponse)
async def transmit(
    session_id: str, user: SessionUser = Depends(require("transmit"))
) -> LabStepResponse:
    session = _session(session_id)
    return await _step(session, user, session.transmit)


@router.post("/{session_id}/encrypt", response_model=LabStepResponse)
async def encrypt(
    session_id: str, user: SessionUser = Depends(require("compose"))
) -> LabStepResponse:
    session = _session(session_id)
    return await _step(session, user, session.encrypt)


# -- Eve's step --------------------------------------------------------------


@router.post("/{session_id}/eve", response_model=LabStepResponse)
async def eve_decide(
    session_id: str,
    body: LabEveRequest,
    user: SessionUser = Depends(require("intercept")),
) -> LabStepResponse:
    session = _session(session_id)
    decisions = [d.model_dump() for d in body.decisions]
    return await _step(session, user, lambda: session.eve_decide(decisions))


# -- Bob's steps -------------------------------------------------------------


@router.post("/{session_id}/respond", response_model=LabStepResponse)
async def respond(
    session_id: str,
    body: LabRespondRequest,
    user: SessionUser = Depends(require("measure")),
) -> LabStepResponse:
    """Bob accepts or refuses the incoming transmission."""
    session = _session(session_id)
    return await _step(session, user, lambda: session.respond(body.accept))


@router.post("/{session_id}/measure", response_model=LabStepResponse)
async def measure(
    session_id: str,
    body: LabBasesRequest,
    user: SessionUser = Depends(require("measure")),
) -> LabStepResponse:
    session = _session(session_id)
    bases = body.bases if body.mode == "manual" else None
    if body.mode == "manual" and bases is None:
        raise HTTPException(
            status_code=422,
            detail={"code": "missing_bases", "message": "Manual mode needs a basis list."},
        )
    return await _step(session, user, lambda: session.measure(bases))


@router.post("/{session_id}/decrypt", response_model=LabStepResponse)
async def decrypt(
    session_id: str, user: SessionUser = Depends(require("decrypt"))
) -> LabStepResponse:
    session = _session(session_id)

    def run() -> list[dict[str, Any]]:
        _, events = session.decrypt()
        return events

    return await _step(session, user, run)


# -- joint classical steps ---------------------------------------------------


@router.post("/{session_id}/compare", response_model=LabStepResponse)
async def compare(
    session_id: str, user: SessionUser = Depends(require("reconcile"))
) -> LabStepResponse:
    session = _session(session_id)
    return await _step(session, user, session.compare)


@router.post("/{session_id}/sample", response_model=LabStepResponse)
async def sample(
    session_id: str,
    body: LabSampleRequest,
    user: SessionUser = Depends(require("reconcile")),
) -> LabStepResponse:
    session = _session(session_id)
    return await _step(session, user, lambda: session.sample(body.fraction))


@router.post("/{session_id}/amplify", response_model=LabStepResponse)
async def amplify(
    session_id: str, user: SessionUser = Depends(require("reconcile"))
) -> LabStepResponse:
    session = _session(session_id)
    return await _step(session, user, session.amplify)
