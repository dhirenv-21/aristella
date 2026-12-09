<div align="center">

<img src="frontend/public/favicon.svg" width="72" alt="Aristella logo" />

# Aristella

**A live BB84 quantum key distribution console with eleven eavesdropping attack models.**

Alice types a message, a shared secret condenses out of polarised photons, the message is encrypted with it,
and Bob only gets the plaintext if the channel survived the crossing.

🏆 **1st place, RIT Quantathon 2026**

[![CI](https://github.com/dhirenv-21/aristella/actions/workflows/ci.yml/badge.svg)](https://github.com/dhirenv-21/aristella/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Python](https://img.shields.io/badge/python-3.10%2B-3776AB?logo=python&logoColor=white)
![React](https://img.shields.io/badge/react-19-61DAFB?logo=react&logoColor=black)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)
![Qiskit](https://img.shields.io/badge/Qiskit-1.x-6929C4?logo=qiskit&logoColor=white)

[Quick start](#quick-start) · [Attack models](#attack-models) · [Screenshots](#screenshots) · [Architecture](#architecture) · [Deployment](#deployment)

</div>

---

![Alice's console after a clean exchange: 0.00% QBER, a distilled key, and the verdict SECURE](docs/screenshots/secure-channel.png)

## Contents

- [Overview](#overview)
- [Highlights](#highlights)
- [Attack models](#attack-models)
- [Screenshots](#screenshots)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
- [Testing and verification](#testing-and-verification)
- [Four windows, four people](#four-windows-four-people)
- [The four stations](#the-four-stations)
- [Automatic mode, in 60 seconds](#automatic-mode-in-60-seconds)
- [Modes](#modes)
- [The protocol, step by step](#the-protocol-step-by-step)
- [After the key exists](#after-the-key-exists)
- [The observer console](#the-observer-console)
- [Does the physics hold up?](#does-the-physics-hold-up)
- [Architecture](#architecture)
- [Reports](#reports)
- [Configuration](#configuration)
- [Deployment](#deployment)
- [Contributing](#contributing)
- [Acknowledgements](#acknowledgements)
- [License](#license)

---

## Overview

Aristella turns the BB84 protocol into something four people can run together in their browsers. Each person
takes a station (Alice, Bob, Eve or Observer), and the server gives each one only the information that role
would really have. Photons are prepared, sent, measured, sifted and checked live, and the session either
produces a shared key or is refused.

Eleven eavesdropping strategies are modelled next to a no-Eve baseline. Several of them are attacks the
error rate **cannot** see, which is the main point the console is built to show: a low QBER is not the same
as a safe channel.

Aristella won **first place at RIT Quantathon 2026**.

## Highlights

- **Real roles, enforced by the API.** Bob's responses carry `alice_basis: null` until reconciliation; Eve
  never receives either side's bits. The UI mirrors these rules but does not decide them.
- **Physics checked against theory.** Seeded sweeps confirm that intercept-resend lands at 25% QBER,
  fractional intercept at 25% × fraction, and clean channels at the injected noise level.
- **Attacks QBER can't catch.** Man-in-the-middle is stopped by classical-channel authentication, and beam
  splitting is handled by privacy amplification shrinking the key. Both are shown, not just described.
- **A real encrypted channel afterwards.** The distilled key seeds AES-256-GCM messaging between Alice and
  Bob, which Eve receives as ciphertext she cannot open. ML-KEM-768 (FIPS 203) is available as a
  post-quantum fallback.
- **Hand-driven laboratory.** Run all eleven protocol steps by hand, photon by photon, with an optional
  human Eve ruling on each photon mid-flight.
- **Exportable evidence.** Every run is stored with its photon log and can be exported as a PDF report or
  a CSV of every photon.

## Attack models

| Attack | What Eve does | Expected QBER | How it is caught |
|---|---|---|---|
| **No Eve** (baseline) | Nothing. Only detector and fibre noise. | ≈ 0% | — |
| **Intercept-Resend** | Measures every photon in a random basis and resends it. | 25% | QBER over the 11% threshold |
| **Fractional Intercept** | Intercepts only a fraction of the pulses to stay quiet. | 25% × fraction | QBER, if the sample is large enough |
| **Beam Splitting** | Splits off extra photons from multi-photon pulses and waits for the bases. | 0% | Privacy amplification removes what she learned |
| **Photon Number Splitting** | Stores photons from multi-photon pulses in quantum memory. | 0% | Decoy states and privacy amplification |
| **Man-in-the-Middle** | Runs BB84 separately with Alice and with Bob and relays traffic. | 0% | Classical-channel authentication fails |
| **Detector Blinding** | Blinds Bob's single-photon detectors with a bright laser and controls their clicks. | ≈ 0% | Detector-side countermeasures (hardware attack) |
| **Time Shift** | Shifts arrival times to exploit efficiency mismatch between Bob's detectors. | ≈ 2% | Detector calibration and monitoring |
| **Adaptive Eve Ramp** | Watches QBER feedback and keeps her attack just under the abort threshold. | ≈ 9% | Statistical monitoring over time |
| **Breidbart** | Measures in the optimal basis, π/8 between rectilinear and diagonal. | ≈ 14.6% | QBER over threshold |
| **Ancilla Entanglement** | Entangles each photon with a local ancilla and reads it after the bases are announced. | ≈ 11% | QBER at the threshold |
| **Noise Injection** | Scrambles polarisation without measuring. Pure denial of service. | up to 50% | QBER; session aborts |

The full definitions live in [`backend/app/quantum/attack_registry.py`](backend/app/quantum/attack_registry.py).

## Screenshots

| | |
|---|---|
| ![Station select](docs/screenshots/station-select.png) | ![Intercept-resend detected](docs/screenshots/intercept-resend-detected.png) |
| **Choose a station.** Alice, Bob, Eve or Observer, each with its own capabilities. | **Eve attacks.** Intercept-resend pushes QBER past the 11% threshold; the key is discarded and decryption is refused. |
| ![Eve Attack Center](docs/screenshots/eve-attack-center.png) | ![Protocol laboratory](docs/screenshots/protocol-lab.png) |
| **Eve Attack Center.** Eleven attack strategies plus a no-Eve baseline, with the predicted QBER shown before you run one. | **Laboratory mode.** Drive BB84 by hand, photon by photon, with or without an adversary. |
| ![Experiment history](docs/screenshots/experiment-history.png) | |
| **Replay and history.** Every run is stored with its photon log, so clean and attacked runs can be compared. | |

*Screenshots are from the app running locally against the real FastAPI backend.*

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, Radix UI, Framer Motion, D3, Recharts, React Flow, TanStack Query |
| Backend | Python 3.10, FastAPI, Uvicorn, WebSockets, SQLAlchemy 2.0 (SQLite), Pydantic, ReportLab |
| Quantum | Qiskit + Qiskit Aer, Cirq, NumPy; optional IBM Quantum runtime for hardware snapshots |
| Crypto | AES-256-GCM session channel, HMAC-signed session tokens, ML-KEM-768 (FIPS 203) fallback via `kyber-py` |
| Deploy | Vercel (frontend), Render via Docker (backend) |

## Quick start

Two processes, backend first. Requires **Python 3.10+** and **Node 20+**.

**Backend**

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --port 8000
```

**Frontend**

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173, pick a station, and create a session. The six-character code it gives you is
what everyone else joins with. API docs are served at http://localhost:8000/docs.

> Want to work on the UI without the backend? Set `VITE_USE_MOCK=true` in `frontend/.env` to use the
> in-browser mock services.

## Testing and verification

From `backend/` with the virtual environment active:

```bash
pip install -r requirements-dev.txt   # test dependencies (pytest, httpx)
pytest                       # unit and API tests (PQC fallback, hybrid defence)
python verify_lab.py         # step ordering, per-role redaction, role guards over HTTP
python verify_physics.py     # QBER statistics vs. theory over seeded runs
python verify_eve_scenarios.py
```

From `frontend/`:

```bash
npm run lint
npm run build                # type-checks with tsc, then builds with Vite
```

All of these run on every push and pull request through [GitHub Actions](.github/workflows/ci.yml).

---

## Four windows, four people

Open the app in four browser tabs. Each one is an independent participant —
identity is held in `sessionStorage`, not `localStorage`, so tab two signing in
as Bob does not reassign tab one.

1. **Tab 1** — create a session as Alice. A six-character code appears in the
   top bar.
2. **Tabs 2–4** — join that code as Bob, Eve and Observer. Taken seats are
   greyed out before you commit to one, and the server refuses a second Alice
   unless you explicitly take the seat over.
3. Drive the protocol from Alice's tab. The others follow live — each arriving
   at *its own* view, not a copy of hers.

Sessions are isolated: two benches can run at once and neither sees the other's
photons.

---

## The four stations

There is no supervisor account, because BB84 has no such role. Each station is
missing capabilities the others have, and the API enforces the split — the UI
only mirrors it.

| Station | Can | Cannot |
|---|---|---|
| **Alice** — Sender | Compose, prepare photons, transmit, reconcile | Measure, decrypt |
| **Bob** — Receiver | Measure, reconcile, decrypt | Compose, transmit |
| **Eve** — Attacker | Tap the fibre mid-flight | Read either endpoint's bits or bases |
| **Observer** — Viewer | See every hand at once, export | Drive any step |

Redaction is real: Bob's API response carries `alice_basis: null` until basis
reconciliation, and Eve's never carries either side's bits. Serving the full
state to every window with a flag on it would quietly delete the problem BB84
solves.

---

## Automatic mode, in 60 seconds

1. **Sign in as Alice** — the station that composes and transmits. Switch to Bob
   (or open a second browser profile) when you need the receiving end.
2. **Secure Comms** → type a message → **Encrypt & transmit**. Watch photons
   cross the fibre, the key funnel shrink 256 → 120 → 90 → key, and the
   ciphertext appear. Press **Decrypt message**: Bob recovers the plaintext.
3. **Eve Attack Center** → arm **Intercept-Resend** → run. QBER jumps to ~25%,
   the console goes red, the key is discarded.
4. Back to **Secure Comms** → **Attempt decryption**. Refused, with the reason.
5. Arm **Man-in-the-Middle** and run. QBER stays at **0%** — the quantum
   statistics look perfect. The session is still refused, because Eve cannot
   forge the authentication tag on the classical channel.
6. Arm **Beam Splitting**. QBER stays at 0% *and* a key is produced — but the
   key rate drops from ~43% to ~34%, because privacy amplification removes
   exactly what Eve learned.

---

## Modes

Chosen when the session is created. The protocol underneath is identical — what
changes is how much the interface says while you drive it.

| Mode | What changes |
|---|---|
| **Learning** | Every explanation expanded by default. |
| **Laboratory** | Explanations on request. The default. |
| **Automatic** | The run drives itself — the Communication screen. |
| **Challenge** | Explanations withheld entirely, and the run is scored. |

Challenge hides exactly the text Learning force-opens, so you can do the tutorial
and then test whether it stuck, on the same screens. Scoring weights the security
decision highest and grades sifting against the expected 50% rather than against
how high it went — Bob is guessing, so a lucky run is not a better one.

---

## The protocol, step by step

**Protocol** in the sidebar. Nothing advances on its own — you drive all eleven
steps.

Two ways to read the same run, switchable in the header and remembered per
window:

| View | What it is |
|---|---|
| **Table** | One row per photon, nine columns, every cell live. The default. |
| **Steps** | The protocol as a sequence of cards, one per action. |

The table is the same protocol, read as a lifecycle instead of a sequence:
Alice's bit and basis (both editable in place — flipping a basis rotates the
photon preview as you click), the prepared state, the photon's progress across
the channel, Bob's filter, what his detector said, whether the bases agreed, and
whether the position survived. Sampling onward is not a per-photon story, so the
table hands back to the cards that already tell it properly.

A cell shows a dot where the backend redacted it. Bob's "Alice basis" column is
dots until reconciliation and his "Alice bit" column stays dots forever — the
interface never fills in a value the server withheld, because that emptiness is
the thing being taught.

Photons leave one at a time. The queue is presentation only and cannot gate a
protocol step: a window that joins after a transmission sees the photons already
delivered rather than replaying a moment it was not present for, and a
background tab whose timers Chrome has throttled stays merely choppy instead of
stranding Bob's accept prompt behind a stalled animation.

Bob never types a bit. He chooses a measurement basis per photon and presses
**Measure**; the bits are what the engine's detector returns. Each reading
carries a confidence that reads `unknown` until the bases are announced, because
that is genuinely what Bob knows — he cannot tell a faithful measurement from a
coin flip at the moment he takes it, and a console that told him would teach the
opposite of the protocol.

Alice writes a message, then either generates her bits or clicks each cell to
flip it, picks a polarisation basis per photon, watches the states form, and
presses **Transmit**. Bob is asked whether to accept the incoming transmission —
he is a participant, not a destination, and refusing is a real outcome. He then
chooses his own measurement bases. They announce bases, watch the mismatched
positions drop out, spend part of the key measuring QBER, and decide whether to
trust what is left.

Tick **Let Eve play herself** and the photons stall mid-flight until whoever is
signed in as Eve rules on each one — filter by filter, with no idea what is
inside them. She sees exactly what a real eavesdropper sees, which is why her
attack is loud.

**The sample size is the whole detection mechanism, and a hand-driven run is
short enough that it can silently be too weak.** Ten sifted bits checked at 20%
is *two* bits, which clears a fully tapped channel more than half the time. The
laboratory computes and displays that blind spot before you commit, and scales
the offered sample sizes up for short runs, so a clean reading never gets
mistaken for a safe one.

The engine refuses out-of-order steps rather than tolerating them: encoding
before bases are chosen, Bob measuring while Eve still holds the fibre, or
distilling a key from a channel over threshold all return a `409` with the
reason.

```bash
cd backend && python verify_lab.py
```

That suite covers step ordering, per-role redaction, the physics across 60
seeded runs per scenario, and the role guards over HTTP.

---

## After the key exists

Key distribution is something you do once. Once Alice and Bob hold identical
secret bits, a **Secure channel** panel opens under the laboratory and they keep
talking under that key — no further photons are sent, and BB84 is not re-run
unless somebody asks for it.

The ciphertext is real. Messages are sealed with AES-256-GCM under a key derived
from the distilled bits, and the frames go to every window on the origin. Sign
in as Eve and watch the conversation arrive as hex she cannot open: she receives
exactly the same traffic and holds none of the key. Frames are recorded, so Eve
joining late finds a full transcript she still cannot read — which is what
tapping a wire actually gets you.

A counter tracks what a **one-time pad** would have spent, one key bit per
plaintext bit. A hand-driven run distils a handful of bits, so the pad is
exhausted before the first word — and the panel says so rather than blocking the
message, because AES stretching a fixed key is the honest alternative and the
trade it makes (computational security instead of information-theoretic) is
worth naming out loud.

---

## The observer console

The **Observer** station gets its own screen rather than the participants'
screens with the controls greyed out — a console full of buttons nobody can
press invites the wrong question. It carries Alice → the quantum channel → Bob
with live counts, the photon stream showing both hands paired, the true error
rate alongside the sampled one, the participant roster, and a narrated event
timeline that can be scrubbed or replayed.

Nothing on it posts a protocol step. The observer's token holds no protocol
permissions, so a control here would be a lie the server would refuse.

---

## Does the physics hold up?

`backend/verify_physics.py` sweeps 40 seeded runs per scenario and asserts the
statistics against theory:

```bash
cd backend && python verify_physics.py
```

| Scenario | Measured QBER | Theory |
|---|---|---|
| No attack, clean channel | 0.00% | 0% |
| No attack, 2% noise | 1.99% | 2% |
| Intercept-resend, full | **25.08%** | 25% |
| Fractional intercept, 40% | **10.09%** | 10% |
| Beam splitting | 0.00% | 0% (undetectable) |
| Man-in-the-middle | 0.00% | 0% (caught by authentication) |

Intercept-resend gives 25% because Eve guesses the basis wrong half the time,
and half of *those* resends are wrong: 0.5 × 0.5 = 0.25.

---

## Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser (one tab per station)"]
        A[Alice] & B[Bob] & E[Eve] & O[Observer]
    end
    subgraph API["FastAPI backend"]
        R[REST API<br/>auth · simulation · lab · experiments · reports]
        W[WebSocket hub<br/>one room per session]
        Q[BB84 engine<br/>bb84 · attacks · lab · crypto]
        T[Digital twin<br/>Qiskit Aer · Cirq]
        D[(SQLite<br/>experiments & photon logs)]
    end
    A & B & E & O -- signed role token --> R
    W -- live photon events --> A & B & E & O
    R --> Q --> W
    Q --> T
    R --> D
```

```
backend/
  main.py           FastAPI app, CORS, routers, WebSocket mount
  app/quantum/      bb84 · attacks · attack_registry · crypto · lab · pqc_fallback · twin_engine
  app/api/          auth · session · simulation · lab · security_lab · twin · experiments · reports
  app/ws/           the live event hub (one optical bench, many subscribers)
  app/database.py   SQLite persistence via SQLAlchemy 2.0
  app/sessions.py   join codes, seats, and one-participant-per-role
  qkd_security/     attack engine: detectors, QBER statistics, Bell test, adaptive duel
  quantum_core/     digital twin: Qiskit/Cirq backends, noise physics, IBM hardware snapshots
  tests/            pytest suite
  verify_*.py       physics and protocol verification sweeps
frontend/src/
  features/         auth · comms · lab · eve · observer · channel · circuit · protocol ·
                    timeline · keys · charts · soc · history · reports · settings · log
  services/         API and mock implementations behind one interface
  store/            simulation store, auth, settings, socket providers
  components/       UI primitives · layout · background FX
  lib/              API client · socket · config · utils
docs/screenshots/   images used in this README
```

### Decisions worth knowing about

**The simulation store lives outside React.** Photon events arrive at ~70/sec.
Every mutation is coalesced into one animation frame, and the photon canvas
reads the particle array *directly* in its own rAF loop — so a 2048-photon
burst costs zero React re-renders. A timer fallback backs up `requestAnimation-
Frame` so a backgrounded tab still advances instead of silently freezing.

**Security decisions are server-side.** `/api/simulation/decrypt` re-checks
authentication and QBER and refuses to return plaintext for a compromised
session, regardless of what the client asks for. The UI mirrors the decision;
it does not make it.

**Many benches, each with its own room.** Events are broadcast to the session
that produced them, never globally, so a transmission started at Alice's console
animates on her Bob's screen and nobody else's. The room comes from the signed
token rather than a query parameter, so a window cannot listen in on a session it
did not join.

**No credentials anywhere.** Stations are selected, not authenticated. The
session token is an HMAC-signed claim naming the role, the session and the seat,
so none of the three can be edited client-side — but no passwords are collected,
transmitted, or stored.

**A seat is claimed, not merely occupied.** Duplicate-role prevention tests
whether the seat has been *taken*, not whether it currently holds a live socket.
Testing the socket would hand Alice's chair away during the gap between joining
and connecting, or while somebody's laptop is asleep — which is the exact
collision the guard exists to prevent.

**Chart colours are validated, not eyeballed.** The palette in
`features/charts/theme.ts` cleared a six-check gate — lightness band, chroma
floor, protan/deutan ΔE, normal-vision floor and contrast — against the dark
chart surface. Series that *mean* good/bad wear reserved status colours and
always ship an icon, so meaning is never carried by colour alone.

---

## Reports

Every run is persisted with its full photon log and event timeline. From
**Experiments**, any session exports as:

- **PDF** — a formatted mission report: configuration, adversary model, security
  assessment, a plain-English interpretation, and the first 28 photons.
- **CSV** — every photon: both bases, both bits, sift/error/sample flags and
  Eve's interaction.

---

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `QS_DATABASE_URL` | `sqlite:///backend/data/quantumsolve.db` | Experiment store |
| `QS_SECRET_KEY` | dev default | Session-token signing — **set this if exposed** |
| `QS_CORS_ORIGINS` | localhost:5173, :4173 | Allowed browser origins |
| `VITE_API_BASE_URL` | `http://127.0.0.1:8000` | Backend the console dials |

Endpoints are also editable at runtime from **Settings** (Alice's console) and
persist to `localStorage`, so the console can be repointed without a rebuild.

---

## Deployment

The frontend and backend deploy separately.

**Backend → Render.** `render.yaml` is a Render Blueprint: in the Render
dashboard choose **New + → Blueprint** and point it at this repository. It
builds the root `Dockerfile` (which copies only `backend/`), generates
`QS_SECRET_KEY`, and mounts a disk for the SQLite database. Set
`QS_CORS_ORIGINS` to your Vercel URL once it exists. The persistent disk needs
a paid instance type; see the comments in `render.yaml`.

**Frontend → Vercel.** Import the repository with `frontend/` as the root
directory. `vercel.json` rewrites every route to `index.html` for client-side
routing. Set `VITE_API_BASE_URL` to the Render URL in the Vercel project's
environment variables, or edit `frontend/.env.production`.

`backend/.env.example` documents every backend variable. Real secrets go in an
untracked `backend/.env` or the hosting dashboard, never in git.

---

---

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks to run, and
how to add a new attack model. To report a security problem, follow [SECURITY.md](SECURITY.md) instead of
opening a public issue.

## Acknowledgements

Built for **RIT Quantathon 2026**, where it took first place, by:

<table>
  <tr>
    <td align="center"><a href="https://github.com/dhirenv-21"><img src="https://github.com/dhirenv-21.png" width="80" alt="" /><br /><sub><b>Dhiren Vasudeva</b></sub></a></td>
    <td align="center"><a href="https://github.com/pardhavreddy0312"><img src="https://github.com/pardhavreddy0312.png" width="80" alt="" /><br /><sub><b>Pardhav Reddy</b></sub></a></td>
    <td align="center"><a href="https://github.com/dhanushiya-17"><img src="https://github.com/dhanushiya-17.png" width="80" alt="" /><br /><sub><b>Dhanushiya</b></sub></a></td>
    <td align="center"><a href="https://github.com/vanikarre8002-design"><img src="https://github.com/vanikarre8002-design.png" width="80" alt="" /><br /><sub><b>vanikarre8002-design</b></sub></a></td>
  </tr>
</table>

BB84 was introduced by Charles Bennett and Gilles Brassard in 1984. The quantum simulation runs on
[Qiskit](https://www.ibm.com/quantum/qiskit) and [Cirq](https://quantumai.google/cirq).

## License

Released under the [MIT License](LICENSE).
