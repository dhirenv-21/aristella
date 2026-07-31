"""Persistence glue between the simulation engine and SQLite."""

from __future__ import annotations

import json
from dataclasses import asdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import Experiment, ExperimentEvent, MessageRecord, SessionLocal
from .quantum.bb84 import SimulationResult


def persist_result(
    result: SimulationResult, operator: str = "alice", db: Session | None = None
) -> int:
    """Write a completed run and its timeline. Returns the experiment row id."""
    own_session = db is None
    db = db or SessionLocal()
    try:
        existing = db.scalar(
            select(Experiment).where(Experiment.session_id == result.session_id)
        )
        if existing is not None:
            return existing.id

        s = result.summary
        experiment = Experiment(
            session_id=result.session_id,
            operator=operator,
            photon_count=s["photon_count"],
            attack=s["attack"],
            attack_strength=s["attack_strength"],
            channel_noise=s["channel_noise"],
            qber_threshold=s["qber_threshold"],
            seed=s["seed"],
            sifted_length=s["sifted_length"],
            qber=s["qber"],
            true_qber=s["true_qber"],
            secure_key_length=s["secure_key_length"],
            secure_key_rate=s["secure_key_rate"],
            eve_information=s["eve_information"],
            channel_integrity=s["channel_integrity"],
            threat_level=s["threat_level"],
            authenticated=s["authenticated"],
            secure=s["secure"],
            aborted_reason=s["aborted"],
            message_length=(result.encrypted or {}).get("length", 0) or 0,
            message_delivered=bool(result.encrypted and not result.encrypted.get("blocked")),
            summary_json=json.dumps(s),
            photons_json=json.dumps([asdict(p) for p in result.photons]),
        )
        experiment.events = [
            ExperimentEvent(
                seq=e["seq"], type=e["type"], payload_json=json.dumps(e["payload"])
            )
            for e in result.events
        ]
        db.add(experiment)

        if result.encrypted and not result.encrypted.get("blocked"):
            db.add(
                MessageRecord(
                    session_id=result.session_id,
                    sender=operator,
                    recipient="bob",
                    ciphertext=result.encrypted["ciphertext"],
                    nonce=result.encrypted["nonce"],
                    tag=result.encrypted["tag"],
                    plaintext=result.params.get("_plaintext", "") or "",
                    delivered=s["secure"],
                    blocked_reason=s["aborted"],
                )
            )

        db.commit()
        db.refresh(experiment)
        return experiment.id
    finally:
        if own_session:
            db.close()


def record_hybrid_pqc_delivery(
    session_id: str, fallback: dict, db: Session | None = None
) -> None:
    """Log a Hybrid PQC fallback delivery into the existing audit trail and
    message record, if this session was persisted.

    A no-op (not an error) when the session was never persisted -- the
    fallback still works against the in-memory session cache regardless;
    this only adds it to the durable audit trail / report when there is a
    row to attach it to.
    """
    own_session = db is None
    db = db or SessionLocal()
    try:
        experiment = db.scalar(
            select(Experiment).where(Experiment.session_id == session_id)
        )
        if experiment is None:
            return

        experiment.message_delivered = True
        experiment.key_source = fallback["key_source"]

        next_seq = len(experiment.events)
        db.add(
            ExperimentEvent(
                experiment_id=experiment.id,
                seq=next_seq,
                type="hybrid_pqc_fallback",
                payload_json=json.dumps(
                    {k: v for k, v in fallback.items() if k != "plaintext"}
                ),
            )
        )

        message = db.scalar(
            select(MessageRecord).where(MessageRecord.session_id == session_id)
        )
        if message is not None:
            message.delivered = True
            message.blocked_reason = None
            message.key_source = fallback["key_source"]

        db.commit()
    finally:
        if own_session:
            db.close()
