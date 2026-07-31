"""SQLite persistence for experiments and their event timelines."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    create_engine,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship, sessionmaker

from .config import settings

engine = create_engine(
    settings.database_url,
    connect_args={"check_same_thread": False},
    future=True,
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Experiment(Base):
    __tablename__ = "experiments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    operator: Mapped[str] = mapped_column(String(32), default="alice")

    photon_count: Mapped[int] = mapped_column(Integer)
    attack: Mapped[str] = mapped_column(String(32), index=True)
    attack_strength: Mapped[float] = mapped_column(Float, default=0.0)
    channel_noise: Mapped[float] = mapped_column(Float, default=0.0)
    qber_threshold: Mapped[float] = mapped_column(Float, default=0.11)
    seed: Mapped[int] = mapped_column(Integer, default=0)

    sifted_length: Mapped[int] = mapped_column(Integer, default=0)
    qber: Mapped[float] = mapped_column(Float, default=0.0)
    true_qber: Mapped[float] = mapped_column(Float, default=0.0)
    secure_key_length: Mapped[int] = mapped_column(Integer, default=0)
    secure_key_rate: Mapped[float] = mapped_column(Float, default=0.0)
    eve_information: Mapped[float] = mapped_column(Float, default=0.0)
    channel_integrity: Mapped[float] = mapped_column(Float, default=0.0)
    threat_level: Mapped[str] = mapped_column(String(16), default="nominal")
    authenticated: Mapped[bool] = mapped_column(Boolean, default=True)
    secure: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    aborted_reason: Mapped[str | None] = mapped_column(String(48), nullable=True)

    message_length: Mapped[int] = mapped_column(Integer, default=0)
    message_delivered: Mapped[bool] = mapped_column(Boolean, default=False)
    key_source: Mapped[str] = mapped_column(String(24), default="bb84")

    summary_json: Mapped[str] = mapped_column(Text, default="{}")
    photons_json: Mapped[str] = mapped_column(Text, default="[]")

    events: Mapped[list["ExperimentEvent"]] = relationship(
        back_populates="experiment",
        cascade="all, delete-orphan",
        order_by="ExperimentEvent.seq",
    )


class ExperimentEvent(Base):
    __tablename__ = "experiment_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    experiment_id: Mapped[int] = mapped_column(
        ForeignKey("experiments.id", ondelete="CASCADE"), index=True
    )
    seq: Mapped[int] = mapped_column(Integer)
    type: Mapped[str] = mapped_column(String(40), index=True)
    payload_json: Mapped[str] = mapped_column(Text, default="{}")

    experiment: Mapped[Experiment] = relationship(back_populates="events")


class MessageRecord(Base):
    """A transmitted message and whether Bob was allowed to open it."""

    __tablename__ = "messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(String(32), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    sender: Mapped[str] = mapped_column(String(32), default="alice")
    recipient: Mapped[str] = mapped_column(String(32), default="bob")
    ciphertext: Mapped[str] = mapped_column(Text)
    nonce: Mapped[str] = mapped_column(String(64))
    tag: Mapped[str] = mapped_column(String(128))
    plaintext: Mapped[str] = mapped_column(Text)
    delivered: Mapped[bool] = mapped_column(Boolean, default=False)
    blocked_reason: Mapped[str | None] = mapped_column(String(64), nullable=True)
    key_source: Mapped[str] = mapped_column(String(24), default="bb84")


def init_db() -> None:
    Base.metadata.create_all(engine)


def get_session() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
