"""CSV and PDF mission reports."""

from __future__ import annotations

import csv
import io
import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    HRFlowable,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import Experiment, get_session
from ..schemas import SessionUser
from ..security import require

router = APIRouter(prefix="/reports", tags=["reports"])

INK = colors.HexColor("#0B1020")
ACCENT = colors.HexColor("#4C7DFF")
MUTED = colors.HexColor("#64748B")
DANGER = colors.HexColor("#E5484D")
OK = colors.HexColor("#12A594")


def _load(db: Session, session_id: str) -> Experiment:
    experiment = db.scalar(select(Experiment).where(Experiment.session_id == session_id))
    if experiment is None:
        raise HTTPException(status_code=404, detail="Experiment not found")
    return experiment


@router.get("/{session_id}/csv")
def csv_report(
    session_id: str,
    db: Session = Depends(get_session),
    user: SessionUser = Depends(require("report")),
) -> StreamingResponse:
    """Per-photon CSV: every basis choice, measurement and error flag."""
    experiment = _load(db, session_id)
    photons = json.loads(experiment.photons_json)

    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow([f"# QuantumSolve AI - BB84 experiment {experiment.session_id}"])
    writer.writerow([f"# generated {datetime.now(timezone.utc).isoformat()}"])
    writer.writerow(
        [
            f"# attack={experiment.attack} strength={experiment.attack_strength}",
            f"noise={experiment.channel_noise}",
            f"qber={experiment.qber:.4f}",
            f"threshold={experiment.qber_threshold}",
            f"secure={experiment.secure}",
            f"key_source={experiment.key_source}",
        ]
    )
    writer.writerow([])
    writer.writerow(
        [
            "index",
            "alice_bit",
            "alice_basis",
            "state",
            "bob_basis",
            "bob_bit",
            "basis_match",
            "sifted",
            "error",
            "sampled",
            "eve_intercepted",
            "eve_basis",
            "eve_bit",
            "eve_passive",
            "lost",
        ]
    )
    basis_name = {0: "rectilinear", 1: "diagonal"}
    for p in photons:
        writer.writerow(
            [
                p["index"],
                p["alice_bit"],
                basis_name.get(p["alice_basis"], p["alice_basis"]),
                p["state"],
                basis_name.get(p["bob_basis"], p["bob_basis"]),
                "" if p["bob_bit"] is None else p["bob_bit"],
                int(p["basis_match"]),
                int(p["sifted"]),
                int(p["error"]),
                int(p["sampled"]),
                int(p["eve_intercepted"]),
                "" if p["eve_basis"] is None else basis_name.get(p["eve_basis"], ""),
                "" if p["eve_bit"] is None else p["eve_bit"],
                int(p["eve_passive"]),
                int(p["lost"]),
            ]
        )

    buffer.seek(0)
    filename = f"quantumsolve-{experiment.session_id}.csv"
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{session_id}/pdf")
def pdf_report(
    session_id: str,
    db: Session = Depends(get_session),
    user: SessionUser = Depends(require("report")),
) -> StreamingResponse:
    """Formatted mission report suitable for handing to a judge."""
    experiment = _load(db, session_id)
    summary = json.loads(experiment.summary_json)
    photons = json.loads(experiment.photons_json)

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title=f"QuantumSolve report {experiment.session_id}",
        author="QuantumSolve AI",
    )

    base = getSampleStyleSheet()
    h1 = ParagraphStyle(
        "h1", parent=base["Title"], fontSize=20, textColor=INK, alignment=0, spaceAfter=2
    )
    sub = ParagraphStyle("sub", parent=base["Normal"], fontSize=9, textColor=MUTED)
    h2 = ParagraphStyle(
        "h2", parent=base["Heading2"], fontSize=12, textColor=ACCENT, spaceBefore=14, spaceAfter=6
    )
    body = ParagraphStyle("body", parent=base["Normal"], fontSize=9.5, leading=14, textColor=INK)

    hybrid_active = experiment.key_source == "hybrid_pqc_fallback"
    if experiment.secure:
        verdict_colour, verdict = OK, "CHANNEL SECURE — KEY ACCEPTED"
    elif hybrid_active:
        verdict_colour = colors.HexColor("#B8860B")  # amber: degraded-but-continuing
        verdict = "QUANTUM CHANNEL COMPROMISED — HYBRID PQC FALLBACK ACTIVE"
    else:
        verdict_colour, verdict = DANGER, "CHANNEL COMPROMISED — KEY DISCARDED"

    story: list = [
        Paragraph("QuantumSolve AI", h1),
        Paragraph("Quantum Secure Communication Center — BB84 Mission Report", sub),
        Spacer(1, 6),
        HRFlowable(width="100%", thickness=1, color=colors.HexColor("#E2E8F0")),
        Spacer(1, 10),
        Paragraph(
            f'<font color="#{verdict_colour.hexval()[2:]}"><b>{verdict}</b></font>',
            ParagraphStyle("verdict", parent=body, fontSize=13),
        ),
        Spacer(1, 4),
        Paragraph(
            f"Session <b>{experiment.session_id}</b> &nbsp;·&nbsp; operator "
            f"<b>{experiment.operator}</b> &nbsp;·&nbsp; "
            f"{experiment.created_at.strftime('%Y-%m-%d %H:%M:%S UTC')}",
            sub,
        ),
    ]

    def kv_table(rows: list[tuple[str, str]]) -> Table:
        table = Table(rows, colWidths=[62 * mm, 108 * mm], hAlign="LEFT")
        table.setStyle(
            TableStyle(
                [
                    ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 9),
                    ("TEXTCOLOR", (0, 0), (0, -1), MUTED),
                    ("TEXTCOLOR", (1, 0), (1, -1), INK),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("LINEBELOW", (0, 0), (-1, -2), 0.4, colors.HexColor("#EDF1F7")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ]
            )
        )
        return table

    story += [
        Paragraph("Protocol configuration", h2),
        kv_table(
            [
                ("Photons transmitted", str(experiment.photon_count)),
                ("Channel noise", f"{experiment.channel_noise * 100:.2f}%"),
                ("Abort threshold", f"{experiment.qber_threshold * 100:.2f}% QBER"),
                ("Sifted key length", str(experiment.sifted_length)),
                ("Basis match rate", f"{summary.get('basis_match_rate', 0) * 100:.1f}%"),
                ("Deterministic seed", str(experiment.seed)),
            ]
        ),
        Paragraph("Adversary model", h2),
        kv_table(
            [
                ("Strategy", summary.get("attack_label", experiment.attack)),
                ("Attack strength", f"{experiment.attack_strength * 100:.0f}%"),
                ("Photons intercepted", str(summary.get("photons_intercepted", 0))),
                ("Photons lost", str(summary.get("photons_lost", 0))),
                ("Eve information bound", f"{experiment.eve_information * 100:.2f}%"),
            ]
        ),
        Paragraph("Security assessment", h2),
        kv_table(
            [
                ("Estimated QBER", f"{experiment.qber * 100:.2f}%"),
                ("True QBER (full sifted key)", f"{experiment.true_qber * 100:.2f}%"),
                ("Secure key length", f"{experiment.secure_key_length} bits"),
                ("Secure key rate", f"{experiment.secure_key_rate * 100:.2f}% of transmitted"),
                ("Channel integrity", f"{experiment.channel_integrity * 100:.1f}%"),
                ("Threat level", experiment.threat_level.upper()),
                ("Classical authentication", "VERIFIED" if experiment.authenticated else "FAILED"),
                ("Abort reason", experiment.aborted_reason or "—"),
                (
                    "Key source",
                    "BB84 quantum key distribution"
                    if experiment.key_source == "bb84"
                    else "Hybrid PQC fallback (ML-KEM-768, FIPS 203)",
                ),
                (
                    "Message delivery",
                    "Delivered and decrypted by Bob"
                    if experiment.message_delivered and experiment.secure
                    else "Delivered via Hybrid PQC fallback — quantum key discarded"
                    if experiment.message_delivered and hybrid_active
                    else "Blocked — channel not trusted"
                    if experiment.message_length
                    else "No message in this session",
                ),
            ]
        ),
    ]

    if hybrid_active:
        story += [
            Paragraph("Hybrid Defense Fallback", h2),
            Paragraph(
                "The quantum channel's error rate exceeded the security threshold, so "
                "its key material was discarded rather than trusted. Rather than "
                "halting communication, the session automatically re-keyed over the "
                "classical channel using a post-quantum key-encapsulation mechanism, "
                "and delivered the message under that key instead. This mirrors the "
                "hybrid key-exchange pattern already used in production systems today "
                "(e.g. TLS 1.3 hybrid KEMs, Signal's PQXDH) -- when one layer's trust "
                "assumption breaks, the system falls back to a layer whose security "
                "rests on an entirely different mathematical hardness assumption, "
                "rather than stopping.",
                body,
            ),
        ]

    interpretation = (
        "Basis reconciliation and QBER estimation stayed within the security bound, so "
        "error correction and privacy amplification produced a key with negligible "
        "leakage to any eavesdropper. Bob was cleared to decrypt."
        if experiment.secure
        else (
            "The classical authentication tag did not verify against the pre-shared key, "
            "indicating a relay between the endpoints. The session was refused before any "
            "key material was used."
            if not experiment.authenticated
            else "The measured error rate exceeded the abort threshold, which is the "
            "signature of an eavesdropper measuring photons in transit. The key was "
            "discarded and decryption was blocked."
        )
    )
    story += [Paragraph("Interpretation", h2), Paragraph(interpretation, body)]

    sample = photons[:28]
    if sample:
        head = [
            "#",
            "A bit",
            "A basis",
            "State",
            "B basis",
            "B bit",
            "Match",
            "Error",
            "Eve",
        ]
        rows = [head] + [
            [
                str(p["index"]),
                str(p["alice_bit"]),
                "+" if p["alice_basis"] == 0 else "x",
                p["state"],
                "+" if p["bob_basis"] == 0 else "x",
                "—" if p["bob_bit"] is None else str(p["bob_bit"]),
                "yes" if p["basis_match"] else "no",
                "yes" if p["error"] else "—",
                "yes" if p["eve_intercepted"] else "—",
            ]
            for p in sample
        ]
        table = Table(rows, hAlign="LEFT", repeatRows=1)
        table.setStyle(
            TableStyle(
                [
                    ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F5F9")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), MUTED),
                    ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#E2E8F0")),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#FAFCFF")]),
                    ("TOPPADDING", (0, 0), (-1, -1), 3),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                ]
            )
        )
        story += [
            Paragraph(f"Photon log (first {len(sample)} of {len(photons)})", h2),
            table,
            Spacer(1, 8),
            Paragraph(
                "Full per-photon data is available as CSV from the same experiment record.",
                sub,
            ),
        ]

    doc.build(story)
    buffer.seek(0)
    filename = f"quantumsolve-{experiment.session_id}.pdf"
    return StreamingResponse(
        buffer,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
