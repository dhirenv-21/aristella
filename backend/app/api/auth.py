"""Station sign-in."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from ..schemas import LoginRequest, LoginResponse, SessionUser
from ..security import ROLE_PROFILES, create_token, current_user

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=LoginResponse)
def login(body: LoginRequest) -> LoginResponse:
    profile = ROLE_PROFILES[body.role]
    callsign = body.callsign.strip() or body.role.title()
    token, expires_at = create_token(body.role, callsign)
    return LoginResponse(
        token=token,
        role=body.role,
        callsign=callsign,
        display_name=str(profile["display_name"]),
        clearance=str(profile["clearance"]),
        permissions=list(profile["permissions"]),  # type: ignore[arg-type]
        expires_at=expires_at,
    )


@router.get("/me", response_model=SessionUser)
def me(user: SessionUser = Depends(current_user)) -> SessionUser:
    return user


@router.get("/roles")
def roles() -> list[dict]:
    return [
        {
            "role": key,
            "display_name": value["display_name"],
            "clearance": value["clearance"],
            "permissions": value["permissions"],
        }
        for key, value in ROLE_PROFILES.items()
    ]
