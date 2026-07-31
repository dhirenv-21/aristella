"""Role-based session tokens.

This is a demonstration console: operators pick a station rather than supplying
credentials, so there is no password handling anywhere in the stack. The token
is a signed, expiring bearer artefact so the role claim cannot be edited
client-side.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from datetime import datetime, timezone

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import settings
from .schemas import SessionUser

# Four participants, no supervisor: the protocol has exactly the roles BB84 has.
# Capabilities are split the way the protocol splits them, so a station is
# physically unable to perform the other side's steps — Alice can send but never
# decrypt, Bob can decrypt but never prepare. `reconcile` is deliberately shared,
# because basis comparison is a conversation between the two endpoints.
ROLE_PROFILES: dict[str, dict[str, object]] = {
    "alice": {
        "display_name": "Alice — Sender",
        "clearance": "QSC-1",
        "permissions": [
            "simulate",
            "compose",
            "transmit",
            "reconcile",
            "attack",
            "configure",
            "read",
            "report",
        ],
    },
    "bob": {
        "display_name": "Bob — Receiver",
        "clearance": "QSC-1",
        "permissions": ["measure", "reconcile", "decrypt", "read", "report"],
    },
    "eve": {
        "display_name": "Eve — Attacker",
        "clearance": "QSC-2",
        "permissions": ["intercept", "attack", "read", "report"],
    },
    "observer": {
        "display_name": "Observer — Viewer",
        "clearance": "QSC-3",
        "permissions": ["read", "report"],
    },
}

bearer = HTTPBearer(auto_error=False)


def _b64e(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _b64d(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def create_token(
    role: str,
    callsign: str,
    session_id: str | None = None,
    ticket: str | None = None,
) -> tuple[str, datetime]:
    """Sign a role claim, optionally bound to one seat in one session.

    `session_id` and `ticket` are what make a token a *participant* rather than
    just a role: the ticket identifies which window holds the seat, so when
    somebody takes Alice's chair the previous window's token stops matching.
    """
    expires = int(time.time()) + settings.token_ttl_seconds
    claims: dict[str, object] = {"role": role, "callsign": callsign, "exp": expires}
    if session_id:
        claims["sid"] = session_id
    if ticket:
        claims["tkt"] = ticket
    body = _b64e(json.dumps(claims).encode())
    sig = _b64e(
        hmac.new(settings.secret_key.encode(), body.encode(), hashlib.sha256).digest()
    )
    return f"{body}.{sig}", datetime.fromtimestamp(expires, tz=timezone.utc)


def decode_token(token: str) -> SessionUser | None:
    try:
        body, sig = token.split(".", 1)
    except ValueError:
        return None

    expected = _b64e(
        hmac.new(settings.secret_key.encode(), body.encode(), hashlib.sha256).digest()
    )
    if not hmac.compare_digest(expected, sig):
        return None

    try:
        claims = json.loads(_b64d(body))
    except (ValueError, json.JSONDecodeError):
        return None

    if claims.get("exp", 0) < time.time():
        return None

    role = claims.get("role")
    profile = ROLE_PROFILES.get(role)
    if not profile:
        return None

    return SessionUser(
        role=role,
        callsign=claims.get("callsign") or role.title(),
        display_name=str(profile["display_name"]),
        clearance=str(profile["clearance"]),
        permissions=list(profile["permissions"]),  # type: ignore[arg-type]
        session_id=claims.get("sid"),
        ticket=claims.get("tkt"),
    )


def current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
) -> SessionUser:
    if creds is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Session token required"
        )
    user = decode_token(creds.credentials)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Session token invalid or expired"
        )
    return user


def require(permission: str):
    """Dependency factory guarding a single capability."""

    def _guard(user: SessionUser = Depends(current_user)) -> SessionUser:
        if permission not in user.permissions:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Station '{user.role}' lacks the '{permission}' capability",
            )
        return user

    return _guard
