"""Experiment history and aggregate statistics from SQLite."""

from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import Integer, cast, func, select
from sqlalchemy.orm import Session

from ..database import Experiment, get_session
from ..schemas import ExperimentDetail, ExperimentOut, SessionUser, StatsResponse
from ..security import current_user

router = APIRouter(prefix="/experiments", tags=["experiments"])


@router.get("", response_model=list[ExperimentOut])
def list_experiments(
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    attack: str | None = None,
    secure: bool | None = None,
    db: Session = Depends(get_session),
    user: SessionUser = Depends(current_user),
) -> list[Experiment]:
    stmt = select(Experiment).order_by(Experiment.created_at.desc())
    if attack:
        stmt = stmt.where(Experiment.attack == attack)
    if secure is not None:
        stmt = stmt.where(Experiment.secure == secure)
    return list(db.scalars(stmt.limit(limit).offset(offset)))


@router.get("/stats", response_model=StatsResponse)
def stats(
    db: Session = Depends(get_session), user: SessionUser = Depends(current_user)
) -> StatsResponse:
    total = db.scalar(select(func.count(Experiment.id))) or 0
    secure_count = (
        db.scalar(select(func.count(Experiment.id)).where(Experiment.secure.is_(True))) or 0
    )
    avg_qber = db.scalar(select(func.avg(Experiment.qber))) or 0.0
    avg_rate = db.scalar(select(func.avg(Experiment.secure_key_rate))) or 0.0
    total_bits = db.scalar(select(func.sum(Experiment.secure_key_length))) or 0

    breakdown_rows = db.execute(
        select(
            Experiment.attack,
            func.count(Experiment.id),
            func.avg(Experiment.qber),
            func.avg(Experiment.secure_key_rate),
            func.sum(cast(Experiment.secure, Integer)),
        ).group_by(Experiment.attack)
    ).all()

    attack_breakdown = [
        {
            "attack": row[0],
            "count": row[1],
            "average_qber": round(float(row[2] or 0.0), 4),
            "average_key_rate": round(float(row[3] or 0.0), 4),
            "secure_count": int(row[4] or 0),
        }
        for row in breakdown_rows
    ]

    recent = list(
        db.scalars(select(Experiment).order_by(Experiment.created_at.desc()).limit(40))
    )
    qber_series = [
        {
            "session_id": e.session_id,
            "timestamp": e.created_at.isoformat(),
            "qber": round(e.qber, 4),
            "threshold": e.qber_threshold,
            "attack": e.attack,
            "key_rate": round(e.secure_key_rate, 4),
            "secure": e.secure,
        }
        for e in reversed(recent)
    ]

    return StatsResponse(
        total_experiments=total,
        secure_sessions=secure_count,
        compromised_sessions=total - secure_count,
        average_qber=round(float(avg_qber), 4),
        average_key_rate=round(float(avg_rate), 4),
        total_key_bits=int(total_bits),
        attack_breakdown=attack_breakdown,
        qber_series=qber_series,
    )


@router.get("/{session_id}", response_model=ExperimentDetail)
def get_experiment(
    session_id: str,
    db: Session = Depends(get_session),
    user: SessionUser = Depends(current_user),
) -> ExperimentDetail:
    experiment = db.scalar(select(Experiment).where(Experiment.session_id == session_id))
    if experiment is None:
        raise HTTPException(status_code=404, detail="Experiment not found")

    return ExperimentDetail(
        **{
            **{
                c.name: getattr(experiment, c.name)
                for c in Experiment.__table__.columns
                if c.name in ExperimentOut.model_fields
            },
            "summary": json.loads(experiment.summary_json),
            "photons": json.loads(experiment.photons_json),
            "events": [
                {
                    "seq": e.seq,
                    "type": e.type,
                    "session_id": experiment.session_id,
                    "payload": json.loads(e.payload_json),
                }
                for e in experiment.events
            ],
        }
    )


@router.delete("/{session_id}", status_code=204, response_class=Response)
def delete_experiment(
    session_id: str,
    db: Session = Depends(get_session),
    user: SessionUser = Depends(current_user),
) -> Response:
    experiment = db.scalar(select(Experiment).where(Experiment.session_id == session_id))
    if experiment is None:
        raise HTTPException(status_code=404, detail="Experiment not found")
    db.delete(experiment)
    db.commit()
    return Response(status_code=204)
