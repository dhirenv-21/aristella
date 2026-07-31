"""Laboratory Mode verification.

`verify_physics.py` asserts that the automatic engine reproduces textbook BB84
statistics. This file does the same job for the hand-driven one, and adds the
two properties the stepwise engine is uniquely responsible for:

  * **Ordering** — no step may run before the protocol has reached it.
  * **Redaction** — no participant may read what the protocol has not yet made
    public to them. Bob cannot see Alice's bases before reconciliation, and Eve
    cannot see either side's at all.

Run it from the `backend` directory:

    .venv/Scripts/python verify_lab.py
"""

from __future__ import annotations

import sys
from pathlib import Path

# Every state label in this suite is a ket — |0>, |1>, |+>, |-> — written with
# real angle brackets. A Windows console defaults to cp1252, which cannot encode
# them, so printing the first passing check would kill the run with a
# UnicodeEncodeError and make a green suite look like a broken one. Force UTF-8
# on the streams before anything is written to them.
for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8", errors="replace")

sys.path.insert(0, str(Path(__file__).resolve().parent))

from fastapi.testclient import TestClient  # noqa: E402

from app.quantum.attacks import AttackStrategy  # noqa: E402
from app.quantum.lab import LabError, LabParams, LabSession  # noqa: E402
from main import app  # noqa: E402

FAILURES: list[str] = []


def check(label: str, condition: bool, extra: str = "") -> None:
    print(("  ok   " if condition else "  FAIL ") + label + (f"  {extra}" if extra else ""))
    if not condition:
        FAILURES.append(label)


def expect_error(label: str, fn, code: str | None = None) -> None:
    try:
        fn()
    except LabError as exc:
        ok = code is None or exc.code == code
        print(("  ok   " if ok else "  FAIL ") + f"{label} -> {exc.code}")
        if not ok:
            FAILURES.append(label)
        return
    print("  FAIL " + label + " -> no error raised")
    FAILURES.append(label)


def walk(session: LabSession, message: str = "m", fraction: float = 0.5) -> LabSession:
    """Run a session through to QBER using the generators at every step."""
    session.stage_message(message)
    session.set_bits(None)
    session.set_bases(None)
    session.encode()
    session.transmit()
    session.measure(None)
    session.compare()
    session.sample(fraction)
    return session


# --------------------------------------------------------------------------
# 1. A clean channel, driven entirely by hand
# --------------------------------------------------------------------------

print("\n[1] clean channel, every step manual")
s = LabSession(LabParams(photon_count=16, channel_noise=0.0), seed=7)

expect_error("bits before a message exists", lambda: s.set_bits(None), "out_of_order")
expect_error("an empty message", lambda: s.stage_message("   "), "empty_message")

s.stage_message("Hello Bob")
bits = [1, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1]
bases = [0, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1]

expect_error("a short bit string", lambda: s.set_bits([1, 0, 1]), "length_mismatch")
expect_error("a non-binary bit", lambda: s.set_bits([2] * 16), "invalid_bit")

s.set_bits(bits)
check("bits stored as typed", [p.alice_bit for p in s.photons] == bits)
expect_error("encoding before bases are chosen", s.encode, "out_of_order")

s.set_bases(bases)
s.encode()
check("bit 1 in + encodes to |1⟩", s.photons[0].state == "|1⟩")
check("bit 0 in × encodes to |+⟩", s.photons[1].state == "|+⟩")

expect_error("measuring before transmission", lambda: s.measure(None), "out_of_order")
s.transmit()

# Bob happens to guess every basis correctly: a clean channel must then be exact.
s.measure(list(bases))
s.compare()
check("all 16 positions sifted", len(s.sifted_indices) == 16)
check("and every one of them agrees", all(p.bob_bit == p.alice_bit for p in s.photons))
s.sample(0.25)
check("QBER is exactly zero", s.qber == 0.0)
check("classical channel authenticates", s.authenticated is True)
check("session not aborted", s.aborted_reason is None)

s.amplify()
check("a key survives distillation", len(s.final_key) > 0)
s.encrypt()
outcome, _ = s.decrypt()
check("decryption allowed", outcome["allowed"] is True)
check("plaintext round-trips", outcome["plaintext"] == "Hello Bob")

# --------------------------------------------------------------------------
# 2. Redaction
# --------------------------------------------------------------------------

print("\n[1b] Bob answers the incoming transmission")
handshake = LabSession(LabParams(photon_count=8, channel_noise=0.0), seed=21)
handshake.stage_message("knock knock")
handshake.set_bits(None)
handshake.set_bases(None)
handshake.encode()
handshake.transmit()
check("Bob has not been asked yet", handshake.bob_accepted is None)
handshake.respond(False)
check("refusing aborts the session", handshake.stage.value == "aborted")
check("and records why", handshake.aborted_reason == "receiver_declined")
expect_error("measuring after a refusal", lambda: handshake.measure(None), "out_of_order")

accepted = LabSession(LabParams(photon_count=8, channel_noise=0.0), seed=22)
accepted.stage_message("knock knock")
accepted.set_bits(None)
accepted.set_bases(None)
accepted.encode()
accepted.transmit()
accepted.respond(True)
check("accepting leaves the protocol where it was", accepted.stage.value == "received")
accepted.measure(None)
check("and measurement then proceeds", accepted.stage.value == "measured")

print("\n[2] each station sees only what it is entitled to")
alice, bob, eve, observer = (s.view(r) for r in ("alice", "bob", "eve", "observer"))

check(
    "Alice never learns Bob's bits outside the public sample",
    all(r["bob_bit"] is None for r in alice["photons"] if not r["sampled"]),
)
check(
    "Bob never learns Alice's bits outside the public sample",
    all(r["alice_bit"] is None for r in bob["photons"] if not r["sampled"]),
)
check("Bob does learn Alice's bases after reconciliation", bob["photons"][0]["alice_basis"] is not None)
check(
    "Eve learns neither side's bits",
    all(
        r["alice_bit"] is None and r["bob_bit"] is None
        for r in eve["photons"]
        if not r["sampled"]
    ),
)
check("Eve is served no key material", eve["key_preview"] == "")
check(
    "the Observer sees both hands",
    all(r["alice_bit"] is not None and r["bob_bit"] is not None for r in observer["photons"]),
)
check(
    "only Bob's console carries the recovered plaintext",
    bob["decryption"]["plaintext"] == "Hello Bob" and alice["decryption"]["plaintext"] is None,
)

print("\n[3] bases stay private until reconciliation")
early = LabSession(LabParams(photon_count=8), seed=3)
early.stage_message("x")
early.set_bits(None)
early.set_bases(None)
early.encode()
early.transmit()
early.measure(None)
check(
    "Bob cannot see Alice's bases before the public comparison",
    all(r["alice_basis"] is None for r in early.view("bob")["photons"]),
)

# --------------------------------------------------------------------------
# 4. Physics
# --------------------------------------------------------------------------

print("\n[4] statistics over 60 seeded runs per scenario")


def mean_qber(attack: AttackStrategy, noise: float = 0.0, runs: int = 60) -> float:
    total = 0.0
    for seed in range(runs):
        session = walk(
            LabSession(
                LabParams(photon_count=64, attack=attack, channel_noise=noise), seed=seed
            )
        )
        total += session.true_qber or 0.0
    return total / runs


quiet = mean_qber(AttackStrategy.NONE)
noisy = mean_qber(AttackStrategy.NONE, noise=0.02)
loud = mean_qber(AttackStrategy.INTERCEPT_RESEND)
split = mean_qber(AttackStrategy.BEAM_SPLITTING)
relay = mean_qber(AttackStrategy.MITM)

print(f"  quiet channel        {quiet * 100:6.2f}%   theory  0%")
print(f"  2% detector noise    {noisy * 100:6.2f}%   theory  2%")
print(f"  intercept-resend     {loud * 100:6.2f}%   theory 25%")
print(f"  beam splitting       {split * 100:6.2f}%   theory  0%  (undetectable)")
print(f"  man-in-the-middle    {relay * 100:6.2f}%   theory  0%  (caught by auth)")

check("a quiet channel is error-free", quiet == 0.0)
check("detector noise shows up at 2%", 0.01 < noisy < 0.03)
check("intercept-resend lands on 25%", 0.22 < loud < 0.28)
check("beam splitting stays invisible to QBER", split == 0.0)
check("MITM stays invisible to QBER", relay == 0.0)

# --------------------------------------------------------------------------
# 5. Eve's own hand on the fibre
# --------------------------------------------------------------------------

print("\n[5] manual interception")
manual = LabSession(LabParams(photon_count=16, eve_manual=True, channel_noise=0.0), seed=11)
manual.stage_message("secret")
manual.set_bits(None)
manual.set_bases(None)
manual.encode()
manual.transmit()
check("the channel stalls until Eve rules", manual.awaiting_eve is True)
expect_error("Bob measuring mid-flight", lambda: manual.measure(None), "out_of_order")
expect_error(
    "a partial set of decisions",
    lambda: manual.eve_decide([{"index": 0, "intercept": True, "basis": 0}]),
    "incomplete_decisions",
)

# She looks at every photon through the rectilinear filter.
manual.eve_decide([{"index": p.index, "intercept": True, "basis": 0} for p in manual.photons])
check("every photon was intercepted", all(p.eve_intercepted for p in manual.photons))
check("what continues to Bob is in Eve's basis", all(p.channel_basis == 0 for p in manual.photons))

manual.measure([p.alice_basis for p in manual.photons])
manual.compare()
manual.sample(0.5)
print(f"  QBER after total manual interception: {(manual.true_qber or 0) * 100:.2f}%")
check("hand interception is just as loud as the automatic kind", (manual.true_qber or 0) > 0.15)

# --------------------------------------------------------------------------
# 6. Refusals
# --------------------------------------------------------------------------

print("\n[6] a compromised channel refuses to produce a key")
burned = walk(
    LabSession(
        LabParams(photon_count=48, attack=AttackStrategy.INTERCEPT_RESEND, channel_noise=0.0),
        seed=2,
    ),
    message="blocked",
)
check("QBER breaches the threshold", (burned.qber or 0) > burned.params.qber_threshold)
check("aborted on QBER", burned.aborted_reason == "qber_above_threshold")
expect_error("distilling a key anyway", burned.amplify, "channel_compromised")

print("\n[7] MITM survives QBER and dies on authentication")
relayed = walk(
    LabSession(LabParams(photon_count=48, attack=AttackStrategy.MITM, channel_noise=0.0), seed=5),
    message="relayed",
)
check("quantum statistics look perfect", relayed.qber == 0.0)
check("the authentication tag does not verify", relayed.authenticated is False)
check("aborted on authentication", relayed.aborted_reason == "authentication_failed")

print("\n[8] restart keeps the message and discards everything else")
burned.restart()
check("back to a staged message", burned.stage.value == "message_staged")
check("the message survives", burned.plaintext == "blocked")
check("the photons do not", burned.photons == [])
check("the QBER reading does not", burned.qber is None)

# --------------------------------------------------------------------------
# 9. The same guards, over HTTP
# --------------------------------------------------------------------------

print("\n[9] role guards over the API")
client = TestClient(app)


def token(role: str) -> dict[str, str]:
    response = client.post("/api/auth/login", json={"role": role, "callsign": role.title()})
    return {"Authorization": f"Bearer {response.json()['token']}"}


roles = sorted(entry["role"] for entry in client.get("/api/auth/roles").json())
check("exactly four roles exist", roles == ["alice", "bob", "eve", "observer"], str(roles))
check(
    "there is no admin station",
    client.post("/api/auth/login", json={"role": "admin"}).status_code == 422,
)

h_alice, h_bob, h_eve = token("alice"), token("bob"), token("eve")
sid = client.post(
    "/api/lab/create", json={"photon_count": 16, "channel_noise": 0.0}, headers=h_alice
).json()["session_id"]

check("Bob cannot open a laboratory", client.post("/api/lab/create", json={}, headers=h_bob).status_code == 403)
check(
    "Bob cannot compose Alice's message",
    client.post(f"/api/lab/{sid}/message", json={"text": "hi"}, headers=h_bob).status_code == 403,
)

client.post(f"/api/lab/{sid}/message", json={"text": "Transfer Approved"}, headers=h_alice)
check(
    "a wrong-length bit string is a conflict, not a crash",
    client.post(f"/api/lab/{sid}/bits", json={"mode": "manual", "bits": [1, 0]}, headers=h_alice).status_code
    == 409,
)
client.post(f"/api/lab/{sid}/bits", json={"mode": "auto"}, headers=h_alice)
check(
    "encoding before bases is refused over HTTP too",
    client.post(f"/api/lab/{sid}/encode", headers=h_alice).status_code == 409,
)
client.post(f"/api/lab/{sid}/bases", json={"mode": "auto"}, headers=h_alice)
client.post(f"/api/lab/{sid}/encode", headers=h_alice)
check("Bob cannot transmit", client.post(f"/api/lab/{sid}/transmit", headers=h_bob).status_code == 403)
client.post(f"/api/lab/{sid}/transmit", headers=h_alice)
check(
    "Alice cannot measure for Bob",
    client.post(f"/api/lab/{sid}/measure", json={"mode": "auto"}, headers=h_alice).status_code == 403,
)
client.post(f"/api/lab/{sid}/measure", json={"mode": "auto"}, headers=h_bob)
check("Eve cannot join reconciliation", client.post(f"/api/lab/{sid}/compare", headers=h_eve).status_code == 403)
client.post(f"/api/lab/{sid}/compare", headers=h_bob)
client.post(f"/api/lab/{sid}/sample", json={"fraction": 0.25}, headers=h_alice)
client.post(f"/api/lab/{sid}/amplify", headers=h_alice)
client.post(f"/api/lab/{sid}/encrypt", headers=h_alice)
check("Alice cannot decrypt", client.post(f"/api/lab/{sid}/decrypt", headers=h_alice).status_code == 403)
delivered = client.post(f"/api/lab/{sid}/decrypt", headers=h_bob)
check(
    "Bob recovers the plaintext",
    delivered.json()["view"]["decryption"]["plaintext"] == "Transfer Approved",
)
check("an unknown session is a 404", client.get("/api/lab/nope", headers=h_eve).status_code == 404)

# --------------------------------------------------------------------------
# 10. Communication sessions
# --------------------------------------------------------------------------

print("\n[10] sessions, seats and isolation")

created = client.post(
    "/api/session/create", json={"display_name": "Ana", "role": "alice", "mode": "laboratory"}
).json()
code = created["session_id"]
check("a session hands back a join code", len(code) == 6, code)
check("the creator holds the seat they asked for", created["role"] == "alice")
check("the token carries the session", created["session_id"] == code)

peek = client.get(f"/api/session/{code}").json()
check("Alice's seat reads as taken", "alice" in peek["taken_roles"])
check("Bob's seat is still offered", "bob" in peek["available_roles"])

joined = client.post(
    "/api/session/join", json={"session_id": code, "role": "bob", "display_name": "Ben"}
)
check("Bob may join", joined.status_code == 200, joined.text[:150])

clash = client.post(
    "/api/session/join", json={"session_id": code, "role": "bob", "display_name": "Impostor"}
)
check("a second Bob is refused", clash.status_code == 409, clash.text[:120])
check(
    "and told why",
    clash.json()["detail"]["code"] == "role_taken",
)
check(
    "unless the seat is explicitly taken over",
    client.post(
        "/api/session/join",
        json={"session_id": code, "role": "bob", "display_name": "Ben", "takeover": True},
    ).status_code
    == 200,
)

check(
    "any number of people may observe",
    client.post(
        "/api/session/join", json={"session_id": code, "role": "observer"}
    ).status_code
    == 200
    and client.post(
        "/api/session/join", json={"session_id": code, "role": "observer"}
    ).status_code
    == 200,
)

check("join codes are case-insensitive", client.get(f"/api/session/{code.lower()}").status_code == 200)
check("an unknown code is a 404", client.get("/api/session/ZZZZZZ").status_code == 404)

# Two benches must not see each other's laboratory.
other = client.post("/api/session/create", json={"role": "alice", "display_name": "Ada"}).json()
check("a second session gets a different code", other["session_id"] != code)

first_lab = client.post(
    "/api/lab/create",
    json={"photon_count": 8},
    headers={"Authorization": f"Bearer {created['token']}"},
).json()
second_lab = client.post(
    "/api/lab/create",
    json={"photon_count": 8},
    headers={"Authorization": f"Bearer {other['token']}"},
).json()
check("each bench runs its own laboratory", first_lab["session_id"] != second_lab["session_id"])
check(
    "and the session records which one is attached",
    client.get(f"/api/session/{code}").json()["lab_session_id"] == first_lab["session_id"],
)

print()
if FAILURES:
    print(f"{len(FAILURES)} check(s) FAILED: {FAILURES}")
    sys.exit(1)
print(
    "Verified — protocol ordering, per-role redaction, physics, role guards "
    "and session isolation all hold."
)
