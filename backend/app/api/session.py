"""Creating and joining communication sessions.

Signing in and joining a session are the same act here: you do not pick a role
in the abstract, you take a specific seat at a specific bench, and the token you
get back says which one. That is what stops two windows both believing they are
Alice.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from ..schemas import (
    ParticipantOut,
    SessionCreateRequest,
    SessionJoinRequest,
    SessionJoinResponse,
    SessionOut,
    SessionUser,
)
from ..security import ROLE_PROFILES, create_token, current_user
from ..sessions import SessionError, registry
from ..ws.manager import hub

router = APIRouter(prefix="/session", tags=["session"])


def _fail(exc: SessionError) -> HTTPException:
    status = 404 if exc.code == "not_found" else 409
    return HTTPException(status_code=status, detail={"code": exc.code, "message": exc.message})


def _out(session) -> SessionOut:
    data = session.as_dict()
    return SessionOut(
        **{**data, "participants": [ParticipantOut(**p) for p in data["participants"]]}
    )


def _issue(session, participant) -> SessionJoinResponse:
    profile = ROLE_PROFILES[participant.role]
    token, expires_at = create_token(
        participant.role, participant.display_name, session.id, participant.ticket
    )
    return SessionJoinResponse(
        token=token,
        role=participant.role,  # type: ignore[arg-type]
        callsign=participant.display_name,
        display_name=str(profile["display_name"]),
        clearance=str(profile["clearance"]),
        permissions=list(profile["permissions"]),  # type: ignore[arg-type]
        expires_at=expires_at,
        session_id=session.id,
        session=_out(session),
    )


@router.post("/create", response_model=SessionJoinResponse)
async def create(body: SessionCreateRequest) -> SessionJoinResponse:
    """Open a bench and take the first seat on it."""
    session = registry.create(mode=body.mode)
    try:
        participant = session.join(body.role, body.display_name)
    except SessionError as exc:
        raise _fail(exc) from exc

    await hub.broadcast(
        "session_created",
        {"session": session.as_dict(), "by": participant.role},
        room=session.id,
    )
    return _issue(session, participant)


@router.post("/join", response_model=SessionJoinResponse)
async def join(body: SessionJoinRequest) -> SessionJoinResponse:
    """Take a named seat at an existing bench."""
    try:
        session = registry.require(body.session_id)
        participant = session.join(body.role, body.display_name, takeover=body.takeover)
    except SessionError as exc:
        raise _fail(exc) from exc

    await hub.broadcast(
        "session_joined",
        {
            "session": session.as_dict(),
            "role": participant.role,
            "display_name": participant.display_name,
        },
        room=session.id,
    )
    return _issue(session, participant)


@router.get("/{session_id}", response_model=SessionOut)
def read(session_id: str) -> SessionOut:
    """Look a session up before joining, so the role picker can grey out seats."""
    try:
        return _out(registry.require(session_id))
    except SessionError as exc:
        raise _fail(exc) from exc


@router.post("/{session_id}/leave")
async def leave(session_id: str, user: SessionUser = Depends(current_user)) -> dict:
    try:
        session = registry.require(session_id)
    except SessionError as exc:
        raise _fail(exc) from exc

    left = session.leave(user.ticket or "")
    if left is not None:
        await hub.broadcast(
            "session_left",
            {"session": session.as_dict(), "role": left.role},
            room=session.id,
        )
    return {"left": left is not None, "session": session.as_dict()}
