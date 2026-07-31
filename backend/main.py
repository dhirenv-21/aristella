"""QuantumSolve AI — Quantum Secure Communication Center API."""

from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app import __version__
from app.api import auth, experiments, lab, reports, security_lab, session, simulation, twin
from app.config import settings
from app.database import engine, init_db
from app.ws import routes as ws_routes

logging.basicConfig(
    level=settings.log_level.upper(),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("quantumsolve")

_STARTED_AT = time.monotonic()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    logger.info("QuantumSolve AI started (env=%s)", settings.environment)
    yield


app = FastAPI(
    title="QuantumSolve AI",
    description="BB84 quantum key distribution mission control API.",
    version=__version__,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix=settings.api_prefix)
app.include_router(session.router, prefix=settings.api_prefix)
app.include_router(simulation.router, prefix=settings.api_prefix)
app.include_router(lab.router, prefix=settings.api_prefix)
app.include_router(experiments.router, prefix=settings.api_prefix)
app.include_router(reports.router, prefix=settings.api_prefix)
app.include_router(twin.router, prefix=settings.api_prefix)
app.include_router(security_lab.router, prefix=settings.api_prefix)
app.include_router(ws_routes.router)


def _probe_qiskit_available() -> bool:
    """Whether the Qiskit Aer backend is actually importable in this environment.

    Checked once at import time rather than per-request: the answer cannot
    change while the process is running, and importing qiskit_aer on every
    health poll would be wasteful.
    """
    try:
        import qiskit_aer  # noqa: F401
    except ImportError:
        return False
    return True


_QISKIT_AVAILABLE = _probe_qiskit_available()


def _probe_database() -> str:
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return "connected"
    except Exception:  # noqa: BLE001 — health check must never itself 500
        logger.exception("Health check: database probe failed")
        return "error"


@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": __version__,
        "database": _probe_database(),
        "uptime": f"{time.monotonic() - _STARTED_AT:.1f}s",
        "qiskit": "ready" if _QISKIT_AVAILABLE else "unavailable",
        # Kept alongside "qiskit" for the Observer Sync Monitor
        # (frontend/src/features/observer/panels/SyncMonitor.tsx), which reads
        # this boolean specifically.
        "qiskit_available": _QISKIT_AVAILABLE,
        "qber_threshold": settings.qber_threshold,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host=settings.host, port=settings.port, reload=True)
