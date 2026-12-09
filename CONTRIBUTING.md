# Contributing to Aristella

Thanks for taking an interest. Bug reports, physics corrections and new attack models are all welcome.

## Setup

Follow the [Quick start](README.md#quick-start) to run the backend (Python 3.10+) and frontend (Node 20+).

## Before you open a pull request

Run the same checks CI runs:

```bash
# backend, with the venv active
cd backend
pip install -r requirements-dev.txt
pytest
python verify_lab.py
python verify_physics.py
python verify_eve_scenarios.py

# frontend
cd frontend
npm run lint
npm run build
```

If your change affects what the console shows, add a screenshot to the pull request.

## Adding an attack model

1. Register an `AttackProfile` in `backend/app/quantum/attack_registry.py` with its expected QBER,
   expected information gain and whether it breaks authentication.
2. Implement its effect on photons in the engine (`backend/app/quantum/attacks.py`, and
   `backend/qkd_security/` if it needs the full attack engine).
3. Add a scenario to `verify_physics.py` or `verify_eve_scenarios.py` that checks the measured QBER
   against the theoretical value.
4. The frontend reads attack metadata from the API, so the Eve Attack Center picks it up automatically.
   Add an entry to the attack table in the README.

## Guidelines

- Security decisions belong on the server. The UI may mirror a decision but must never make one.
- Never send a station data its role would not have in real BB84; redaction is part of what the app teaches.
- Keep commits focused and write messages in the imperative ("Add Breidbart attack").
- No secrets in git. Backend secrets go in an untracked `backend/.env` or the hosting dashboard.

## Reporting bugs

Open an issue using the bug report template. Include the station, mode, attack and steps to reproduce.
For security problems, see [SECURITY.md](SECURITY.md).
