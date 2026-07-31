"""Pydantic request/response contracts. These mirror the frontend TS types."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from .config import settings
from .quantum import lab
from .quantum.attacks import AttackStrategy

Role = Literal["alice", "bob", "eve", "observer"]


class LoginRequest(BaseModel):
    role: Role
    callsign: str = Field(default="", max_length=48)


class LoginResponse(BaseModel):
    token: str
    role: Role
    callsign: str
    display_name: str
    clearance: str
    permissions: list[str]
    expires_at: datetime
    session_id: str | None = None


# --- Communication sessions -------------------------------------------------


class SessionCreateRequest(BaseModel):
    display_name: str = Field(default="", max_length=32)
    role: Role = "alice"
    mode: Literal["learning", "laboratory", "automatic", "challenge"] = "laboratory"


class SessionJoinRequest(BaseModel):
    session_id: str = Field(min_length=1, max_length=16)
    role: Role
    display_name: str = Field(default="", max_length=32)
    # Set when the operator has been told the seat is taken and wants it anyway.
    takeover: bool = False


class ParticipantOut(BaseModel):
    role: str
    display_name: str
    connected: bool
    joined_at: float


class SessionOut(BaseModel):
    session_id: str
    created_at: float
    mode: str
    participants: list[ParticipantOut]
    taken_roles: list[str]
    available_roles: list[str]
    lab_session_id: str | None = None
    run_session_id: str | None = None
    participant_count: int


class SessionJoinResponse(LoginResponse):
    session: SessionOut


class SessionUser(BaseModel):
    role: Role
    callsign: str
    display_name: str
    clearance: str
    permissions: list[str]
    # Present once the station has joined a communication session. A token
    # without these is a bare role claim — enough to browse, not to participate.
    session_id: str | None = None
    ticket: str | None = None


class SimulationRequest(BaseModel):
    photon_count: int = Field(default=settings.default_photon_count, ge=16, le=2048)
    attack: AttackStrategy = AttackStrategy.NONE
    attack_strength: float = Field(default=1.0, ge=0.0, le=1.0)
    channel_noise: float = Field(default=settings.default_noise, ge=0.0, le=0.4)
    qber_threshold: float = Field(default=settings.qber_threshold, ge=0.01, le=0.5)
    sample_fraction: float = Field(default=settings.sample_fraction, ge=0.05, le=0.6)
    message: str | None = Field(default=None, max_length=2000)
    seed: int | None = None
    persist: bool = True


class PhotonOut(BaseModel):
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


class SimulationEvent(BaseModel):
    seq: int
    type: str
    session_id: str
    payload: dict[str, Any]


class SimulationResponse(BaseModel):
    session_id: str
    params: dict[str, Any]
    summary: dict[str, Any]
    photons: list[PhotonOut]
    events: list[SimulationEvent]
    encrypted: dict[str, Any] | None = None
    key_preview: str = ""


class DecryptRequest(BaseModel):
    session_id: str
    use_hybrid_pqc: bool = False


class DecryptResponse(BaseModel):
    allowed: bool
    plaintext: str | None = None
    reason: str | None = None
    qber: float
    qber_threshold: float
    authenticated: bool
    threat_level: str
    key_source: str = "bb84"
    quantum_channel_status: str = "secure"
    pqc_details: dict[str, Any] | None = None


class AttackProfileOut(BaseModel):
    id: str | None = None
    key: str
    aliases: list[str] = Field(default_factory=list)
    label: str
    summary: str
    description: str | None = None
    expected_qber: float
    expected_info: float
    breaks_authentication: bool
    stealth: str
    tunable: bool = False
    needs_fraction: bool = False
    strength_label: str = ""
    tone: str = "nominal"
    quantum_supported: bool = False
    quantum: bool = False


class ExperimentOut(BaseModel):
    id: int
    session_id: str
    created_at: datetime
    operator: str
    photon_count: int
    attack: str
    attack_strength: float
    channel_noise: float
    qber: float
    true_qber: float
    qber_threshold: float
    sifted_length: int
    secure_key_length: int
    secure_key_rate: float
    eve_information: float
    channel_integrity: float
    threat_level: str
    authenticated: bool
    secure: bool
    aborted_reason: str | None
    message_length: int
    message_delivered: bool

    model_config = {"from_attributes": True}


class ExperimentDetail(ExperimentOut):
    summary: dict[str, Any]
    photons: list[PhotonOut]
    events: list[SimulationEvent]


# --- Laboratory Mode -------------------------------------------------------
#
# One request model per hand-driven protocol step. `mode` chooses between the
# generator and the operator's own choices; the corresponding list is required
# only in manual mode, and the engine rejects a wrong-length one.


class LabCreateRequest(BaseModel):
    photon_count: int = Field(default=lab.DEFAULT_PHOTONS, ge=lab.MIN_PHOTONS, le=lab.MAX_PHOTONS)
    channel_noise: float = Field(default=0.0, ge=0.0, le=0.4)
    qber_threshold: float = Field(default=settings.qber_threshold, ge=0.01, le=0.5)
    sample_fraction: float = Field(default=settings.sample_fraction, ge=0.05, le=0.6)
    attack: AttackStrategy = AttackStrategy.NONE
    attack_strength: float = Field(default=1.0, ge=0.0, le=1.0)
    eve_manual: bool = False
    seed: int | None = None


class LabMessageRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


class LabBitsRequest(BaseModel):
    mode: Literal["auto", "manual"] = "auto"
    bits: list[int] | None = None


class LabBasesRequest(BaseModel):
    mode: Literal["auto", "manual"] = "auto"
    bases: list[int] | None = None


class LabEveDecision(BaseModel):
    index: int = Field(ge=0)
    intercept: bool = False
    basis: int | None = Field(default=None, ge=0, le=1)


class LabEveRequest(BaseModel):
    decisions: list[LabEveDecision]


class LabRespondRequest(BaseModel):
    accept: bool = True


class LabSampleRequest(BaseModel):
    fraction: float | None = Field(default=None, ge=0.05, le=0.6)


class LabRestartRequest(BaseModel):
    keep_message: bool = True


class LabView(BaseModel):
    """The session as one participant is entitled to see it.

    Deliberately permissive about the inner shapes: which photon fields are
    populated depends on the reader's role and how far the protocol has run, and
    pinning that down in the schema would just duplicate `LabSession.view`.
    """

    session_id: str
    role: str
    stage: str
    stage_index: int
    stages: list[str]
    params: dict[str, Any]
    awaiting_eve: bool
    bob_accepted: bool | None = None
    message: str | None = None
    message_staged: bool
    photons: list[dict[str, Any]]
    sifted_indices: list[int]
    sample_indices: list[int]
    qber: float | None = None
    true_qber: float | None = None
    authenticated: bool | None = None
    aborted: str | None = None
    key_preview: str = ""
    key_length: int = 0
    encrypted: dict[str, Any] | None = None
    decryption: dict[str, Any] | None = None
    summary: dict[str, Any]


class LabStepResponse(BaseModel):
    """Every step returns the fresh view plus the events it produced."""

    view: LabView
    events: list[dict[str, Any]]


class StatsResponse(BaseModel):
    total_experiments: int
    secure_sessions: int
    compromised_sessions: int
    average_qber: float
    average_key_rate: float
    total_key_bits: int
    attack_breakdown: list[dict[str, Any]]
    qber_series: list[dict[str, Any]]
