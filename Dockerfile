# QuantumSolve AI backend — production image for Render.
#
# Built from the repo root so it can COPY just backend/, keeping the frontend
# (deployed separately to Vercel) out of this image entirely.
FROM python:3.10-slim

# build-essential: safety net in case any dependency (qiskit-aer, numpy,
# scipy) falls back to a source build on this platform instead of using a
# prebuilt wheel. Removed from the final layer's apt cache to keep the image
# lean; the compiled packages themselves remain in site-packages.
RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential \
    && rm -rf /var/lib/apt/lists/*

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app/backend

# Install dependencies before copying the rest of the source so code-only
# changes don't invalidate this layer and force a full qiskit-aer reinstall.
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ .

EXPOSE 8000

# Single worker: SimulationHub, the session registry, and the run cache are
# in-process state (see backend/app/ws/manager.py, app/sessions.py,
# app/store.py) — a second worker would not share them and rooms would
# randomly desync depending which process handled a request.
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
