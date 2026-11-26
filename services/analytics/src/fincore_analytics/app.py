"""FastAPI application factory.

``create_app()`` builds a fresh engine and score store each time, so tests can
start from a clean, deterministic state without global variables.
"""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .errors import register_exception_handlers
from .risk import RiskEngine, ScoreStore
from .routes import router
from .settings import RULES_VERSION, Settings

VERSION = "0.1.0"
# Next.js can move to another loopback port when the default is busy. Allow any
# local port, but never a remote origin.
ALLOWED_ORIGIN_REGEX = r"^http://(?:localhost|127\.0\.0\.1):\d{2,5}$"


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create the analytics app with optional injected settings."""
    active = Settings.from_env() if settings is None else settings
    app = FastAPI(
        title="FinCore risk analytics",
        version=VERSION,
        description=(
            "Decimal-only financial calculations and deterministic, explainable "
            "rule-based risk scoring. Not a machine-learning model."
        ),
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[],
        allow_origin_regex=ALLOWED_ORIGIN_REGEX,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["content-type", "authorization", "x-request-id"],
    )
    app.state.settings = active
    app.state.risk_engine = RiskEngine(active)
    app.state.score_store = ScoreStore(active.history_size)
    register_exception_handlers(app)
    app.include_router(router)
    return app


# Uvicorn (and Dockerfile.analytics) import `app` directly, while the tests use
# create_app() to obtain a fresh, isolated instance.
app = create_app()

__all__ = ["VERSION", "app", "create_app"]
