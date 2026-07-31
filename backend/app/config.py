"""Runtime configuration for the QuantumSolve backend."""

from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(exist_ok=True)


_DEV_SECRET = "quantumsolve-dev-secret-change-me"


class Settings:
    """Environment-driven settings with demo-friendly defaults."""

    app_name: str = "QuantumSolve AI"
    api_prefix: str = "/api"

    # Deployment environment. "production" tightens a few guards below —
    # everything else behaves identically regardless of this value.
    environment: str = os.getenv("QS_ENV", "development")

    # Bind address for the dev entrypoint (main.py's __main__ block). Render
    # and other PaaS targets invoke uvicorn directly via the Dockerfile CMD
    # and ignore this, but it keeps that block honest instead of hardcoded.
    host: str = os.getenv("QS_HOST", "127.0.0.1")
    port: int = int(os.getenv("QS_PORT", "8000"))

    log_level: str = os.getenv("QS_LOG_LEVEL", "info")

    database_url: str = os.getenv(
        "QS_DATABASE_URL", f"sqlite:///{(DATA_DIR / 'quantumsolve.db').as_posix()}"
    )

    # Token signing secret. Demo default is fine for a local/offline hackathon
    # deployment; override with QS_SECRET_KEY for anything network-exposed.
    secret_key: str = os.getenv("QS_SECRET_KEY", _DEV_SECRET)
    token_ttl_seconds: int = int(os.getenv("QS_TOKEN_TTL", str(60 * 60 * 12)))

    # Browser origins allowed to talk to this API.
    cors_origins: list[str] = os.getenv(
        "QS_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173",
    ).split(",")

    # Physics / protocol defaults.
    default_photon_count: int = 128
    default_noise: float = 0.02
    qber_threshold: float = 0.11  # classic BB84 security bound
    sample_fraction: float = 0.25  # fraction of sifted key spent on QBER estimation


settings = Settings()

if settings.environment == "production" and settings.secret_key == _DEV_SECRET:
    raise RuntimeError(
        "QS_ENV=production but QS_SECRET_KEY is unset (still the demo default). "
        "Set QS_SECRET_KEY to a real secret before deploying — tokens signed "
        "with the demo key are forgeable by anyone who has read this file."
    )
