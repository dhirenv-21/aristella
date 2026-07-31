"""End-to-end integration tests for the Hybrid Defense Fallback feature,
exercised through the real FastAPI app (not just the pqc_fallback module in
isolation) -- login, run a compromised BB84 session, and decrypt with and
without the fallback toggle.

Role scoping matches the app's own model: Alice has `simulate`, Bob has
`decrypt`; both have `report`.

Note on the fixture: app.database creates its SQLAlchemy `engine` as a
module-level singleton bound to `settings.database_url` at *first import*.
That means the test DB path must be fixed and the env var set BEFORE
`app.database`/`main` are ever imported in this process -- doing it inside a
per-test fixture doesn't work, because only the first test's env var change
actually takes effect. Hence: one temp DB for the whole module, set up here
at module scope, before the app is imported anywhere below.

Run from the `backend` directory: pytest tests/test_hybrid_fallback_api.py -v
"""
from __future__ import annotations

import os
import shutil
import tempfile

import pytest

_TMP_DIR = tempfile.mkdtemp(prefix="quantumsolve_test_")
os.environ["QS_DATABASE_URL"] = f"sqlite:///{os.path.join(_TMP_DIR, 'test.db')}"

from fastapi.testclient import TestClient  # noqa: E402

from app.database import init_db  # noqa: E402
from main import app as fastapi_app  # noqa: E402


@pytest.fixture(scope="module", autouse=True)
def _setup_db():
    init_db()
    yield
    shutil.rmtree(_TMP_DIR, ignore_errors=True)


@pytest.fixture()
def client():
    with TestClient(fastapi_app) as c:
        yield c


def _token(client: TestClient, role: str) -> str:
    resp = client.post("/api/auth/login", json={"role": role, "callsign": "Test"})
    assert resp.status_code == 200
    return resp.json()["token"]


def _headers(client: TestClient, role: str) -> dict:
    return {"Authorization": f"Bearer {_token(client, role)}"}


def _run_session(client: TestClient, *, attack: str, strength: float, message: str,
                  seed: int, noise: float = 0.0) -> dict:
    resp = client.post(
        "/api/simulation/run",
        json={
            "photon_count": 256,
            "attack": attack,
            "attack_strength": strength,
            "channel_noise": noise,
            "message": message,
            "seed": seed,
            "persist": True,
        },
        headers=_headers(client, "alice"),
    )
    assert resp.status_code == 200
    return resp.json()


def test_compromised_session_blocks_decryption_without_fallback(client):
    body = _run_session(
        client, attack="intercept_resend", strength=1.0,
        message="the launch codes are hidden here", seed=1,
    )
    assert body["summary"]["qber"] > body["summary"]["qber_threshold"], (
        "Test setup assumption: full-strength intercept-resend must exceed the "
        "abort threshold, or this test isn't exercising the compromised path."
    )
    session_id = body["session_id"]

    decrypt_resp = client.post(
        "/api/simulation/decrypt",
        json={"session_id": session_id, "use_hybrid_pqc": False},
        headers=_headers(client, "bob"),
    )
    assert decrypt_resp.status_code == 200
    out = decrypt_resp.json()
    assert out["allowed"] is False
    assert out["plaintext"] is None
    assert out["quantum_channel_status"] == "compromised"
    assert out["key_source"] == "bb84"


def test_compromised_session_delivers_via_hybrid_pqc_fallback(client):
    message = "the launch codes are hidden here"
    body = _run_session(
        client, attack="intercept_resend", strength=1.0, message=message, seed=1,
    )
    session_id = body["session_id"]

    decrypt_resp = client.post(
        "/api/simulation/decrypt",
        json={"session_id": session_id, "use_hybrid_pqc": True},
        headers=_headers(client, "bob"),
    )
    assert decrypt_resp.status_code == 200
    out = decrypt_resp.json()
    assert out["allowed"] is True
    assert out["plaintext"] == message
    assert out["key_source"] == "hybrid_pqc_fallback"
    assert out["quantum_channel_status"] == "compromised"
    assert out["pqc_details"]["kem_public_key_bytes"] == 1184


def test_secure_session_unaffected_by_fallback_toggle(client):
    """When the channel IS secure, the fallback toggle must have no effect
    -- the existing BB84 path is used exactly as before. Confirms this
    feature is additive, not a behavior change to the normal case."""
    message = "hello bob"
    body = _run_session(
        client, attack="none", strength=0.0, message=message, seed=42, noise=0.0,
    )
    assert body["summary"]["secure"] is True
    session_id = body["session_id"]

    for toggle in (False, True):
        decrypt_resp = client.post(
            "/api/simulation/decrypt",
            json={"session_id": session_id, "use_hybrid_pqc": toggle},
            headers=_headers(client, "bob"),
        )
        out = decrypt_resp.json()
        assert out["allowed"] is True
        assert out["plaintext"] == message
        assert out["key_source"] == "bb84"
        assert out["quantum_channel_status"] == "secure"


def test_mitm_authentication_failure_does_not_offer_fallback(client):
    """A man-in-the-middle attack breaks classical channel authentication,
    not just QBER -- the hybrid fallback must NOT apply here, since an
    attacker controlling the classical channel could intercept the PQC key
    exchange just as easily. This is the security-scope guard documented in
    pqc_fallback.py, verified end-to-end."""
    catalogue = client.get(
        "/api/simulation/attacks", headers=_headers(client, "alice")
    ).json()
    mitm_keys = [a["key"] for a in catalogue if a["breaks_authentication"]]
    if not mitm_keys:
        pytest.skip("No attack profile in this build breaks authentication")

    body = _run_session(
        client, attack=mitm_keys[0], strength=1.0, message="secret", seed=7,
    )
    if body["summary"]["authenticated"]:
        pytest.skip("This attack profile did not break authentication for this seed")
    session_id = body["session_id"]

    decrypt_resp = client.post(
        "/api/simulation/decrypt",
        json={"session_id": session_id, "use_hybrid_pqc": True},
        headers=_headers(client, "bob"),
    )
    out = decrypt_resp.json()
    assert out["allowed"] is False
    assert out["key_source"] == "bb84"  # fallback never engaged


def test_hybrid_fallback_recorded_in_pdf_and_csv_report(client):
    """The report should reflect the fallback, not just the raw endpoint --
    proves the audit-trail/report wiring, not only the crypto."""
    body = _run_session(
        client, attack="intercept_resend", strength=1.0, message="report me", seed=3,
    )
    session_id = body["session_id"]

    client.post(
        "/api/simulation/decrypt",
        json={"session_id": session_id, "use_hybrid_pqc": True},
        headers=_headers(client, "bob"),
    )

    report_headers = _headers(client, "bob")
    pdf_resp = client.get(f"/api/reports/{session_id}/pdf", headers=report_headers)
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"] == "application/pdf"
    assert len(pdf_resp.content) > 1000  # a real, non-trivial PDF was generated

    csv_resp = client.get(f"/api/reports/{session_id}/csv", headers=report_headers)
    assert csv_resp.status_code == 200
    assert "key_source=hybrid_pqc_fallback" in csv_resp.text
