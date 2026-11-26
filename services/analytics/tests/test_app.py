"""Application wiring and environment-driven settings."""

import pytest
from fastapi.testclient import TestClient

from fincore_analytics import Settings, create_app
from fincore_analytics.settings import SettingsError


def test_health(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "fincore-analytics"}


def test_ready_shows_safe_defaults(client: TestClient) -> None:
    response = client.get("/ready")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ready",
        "service": "fincore-analytics",
        "scoring": "deterministic-rules",
        "rules_version": "rules-v1",
        "history_size": 50,
        "batch_max_items": 100,
        "amount_ratio_medium": "1.5000",
        "amount_ratio_high": "2.5000",
    }


def test_ready_reflects_environment_settings() -> None:
    settings = Settings.from_env(
        {
            "FINCORE_RISK_AMOUNT_RATIO_HIGH": "3",
            "FINCORE_RISK_HISTORY_SIZE": "2",
            "FINCORE_RISK_BATCH_MAX_ITEMS": "3",
        }
    )
    with TestClient(create_app(settings)) as client:
        body = client.get("/ready").json()
    assert body["amount_ratio_high"] == "3.0000"
    assert body["history_size"] == 2
    assert body["batch_max_items"] == 3


def test_settings_reject_non_integer_env_value() -> None:
    with pytest.raises(SettingsError, match="VELOCITY_HIGH"):
        Settings.from_env({"FINCORE_RISK_VELOCITY_HIGH": "1.5"})


def test_settings_reject_inconsistent_bands() -> None:
    with pytest.raises(SettingsError, match="medium"):
        Settings.from_env({"FINCORE_RISK_BAND_MEDIUM_MIN": "80", "FINCORE_RISK_BAND_HIGH_MIN": "80"})
