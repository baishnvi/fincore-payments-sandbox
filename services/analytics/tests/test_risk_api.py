"""HTTP tests for rule-based risk scoring, explanations and batches."""

import pytest
from fastapi.testclient import TestClient

from fincore_analytics import Settings, create_app


def signals(**overrides: object) -> dict[str, object]:
    """Build a deterministic low-risk payload, with optional overrides."""
    payload: dict[str, object] = {
        "amount": "100.0000",
        "average_balance": "1000.0000",
        "velocity_last_hour": 1,
        "hour": 12,
    }
    payload.update(overrides)
    return payload


def test_low_score(client: TestClient) -> None:
    response = client.post("/risk/score", json=signals())
    assert response.status_code == 200
    assert response.json() == {
        "score_id": "rs-000001",
        "score": 0,
        "band": "low",
        "amount_ratio": "0.1000",
        "reasons": [],
        "rules_version": "rules-v1",
    }


def test_medium_score_lists_reasons_and_weights(client: TestClient) -> None:
    response = client.post(
        "/risk/score",
        json=signals(amount="2000.0000", velocity_last_hour=5, new_device=True),
    )
    assert response.status_code == 200
    body = response.json()
    assert body["score_id"] == "rs-000001"
    assert body["score"] == 35
    assert body["band"] == "medium"
    assert body["amount_ratio"] == "2.0000"
    assert [reason["code"] for reason in body["reasons"]] == [
        "AMOUNT_RATIO_MEDIUM",
        "VELOCITY_MEDIUM",
        "NEW_DEVICE",
    ]
    assert [reason["weight"] for reason in body["reasons"]] == ["15.0000", "10.0000", "10.0000"]
    assert sum(reason["points"] for reason in body["reasons"]) == body["score"]


def test_high_score(client: TestClient) -> None:
    response = client.post(
        "/risk/score",
        json=signals(
            amount="5000.0000",
            velocity_last_hour=10,
            hour=23,
            cross_border=True,
            prior_disputes=2,
        ),
    )
    assert response.status_code == 200
    body = response.json()
    assert body["score"] == 90
    assert body["band"] == "high"
    assert body["amount_ratio"] == "5.0000"
    assert [reason["code"] for reason in body["reasons"]] == [
        "AMOUNT_RATIO_HIGH",
        "VELOCITY_HIGH",
        "UNUSUAL_HOUR",
        "CROSS_BORDER",
        "PRIOR_DISPUTES",
    ]
    assert sum(reason["points"] for reason in body["reasons"]) == 90
    assert body["reasons"][0]["detail"] == (
        "amount 5000.0000 is 5.0000x the average balance 1000.0000 "
        "(high threshold 2.5000x)"
    )


def test_explain_returns_the_stored_score_and_a_summary(client: TestClient) -> None:
    scored = client.post("/risk/score", json=signals(hour=23)).json()
    explained = client.get(f"/risk/explain/{scored['score_id']}")
    assert explained.status_code == 200
    body = explained.json()
    assert body["score"] == scored
    assert body["summary"] == "score 10/100 (low): hour 23 is outside the normal window 22:00-06:00 (+10)."


def test_explain_unknown_id(client: TestClient) -> None:
    response = client.get("/risk/explain/rs-999999")
    assert response.status_code == 404
    assert response.json()["error"] == {
        "code": "SCORE_NOT_FOUND",
        "message": "unknown score_id: rs-999999",
        "field": "score_id",
    }


def test_float_amount_rejected(client: TestClient) -> None:
    response = client.post("/risk/score", json=signals(amount=100.0))
    assert response.status_code == 422
    assert response.json()["error"] == {
        "code": "INVALID_MONEY",
        "message": "amount must be a JSON string; numbers are not accepted",
        "field": "amount",
    }


@pytest.mark.parametrize(
    ("amount", "code"),
    [("1.23456", "PRECISION_ERROR"), ("NaN", "INVALID_MONEY"), ("Infinity", "INVALID_MONEY")],
)
def test_bad_amounts_rejected(client: TestClient, amount: str, code: str) -> None:
    response = client.post("/risk/score", json=signals(amount=amount))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == code
    assert response.json()["error"]["field"] == "amount"


@pytest.mark.parametrize(
    "overrides",
    [{"velocity_last_hour": -1}, {"hour": 24}, {"prior_disputes": 1.5}, {"average_balance": "0"}],
)
def test_invalid_signals_rejected(client: TestClient, overrides: dict[str, object]) -> None:
    response = client.post("/risk/score", json=signals(**overrides))
    assert response.status_code == 422
    assert response.json()["error"]["code"] in ("INVALID_REQUEST", "INVALID_MONEY")


def test_batch_partial_failure_keeps_valid_items(client: TestClient) -> None:
    response = client.post(
        "/risk/batch",
        json={
            "items": [
                signals(),
                signals(amount=100.0),
                signals(amount="5000.0000", velocity_last_hour=10, hour=23),
                {"amount": "100.0000", "average_balance": "1000.0000", "velocity_last_hour": 1, "hour": 12, "extra": 1},
            ]
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["scored_count"] == 2
    assert body["failed_count"] == 2
    assert [item["status"] for item in body["items"]] == ["ok", "error", "ok", "error"]
    assert [item.get("score", {}).get("score_id") if item["score"] else None for item in body["items"]] == [
        "rs-000001",
        None,
        "rs-000002",
        None,
    ]
    assert body["items"][1]["error"]["code"] == "INVALID_MONEY"
    assert body["items"][3]["error"]["code"] == "INVALID_REQUEST"
    assert body["items"][3]["error"]["field"] == "extra"

    # An invalid item did not consume an id or corrupt the following score:
    # ratio 30 + velocity 25 + unusual hour 10 = 65.
    explained = client.get("/risk/explain/rs-000002").json()
    assert explained["score"]["score"] == 65
    assert explained["score"]["band"] == "medium"


def test_batch_limit_is_a_stable_422() -> None:
    settings = Settings.from_env({"FINCORE_RISK_BATCH_MAX_ITEMS": "1"})
    with TestClient(create_app(settings)) as client:
        response = client.post("/risk/batch", json={"items": [signals(), signals()]})
    assert response.status_code == 422
    assert response.json()["error"] == {
        "code": "BATCH_TOO_LARGE",
        "message": "batch must contain at most 1 items",
        "field": "items",
    }


def test_only_last_n_scores_are_retained() -> None:
    settings = Settings.from_env({"FINCORE_RISK_HISTORY_SIZE": "2"})
    with TestClient(create_app(settings)) as client:
        for velocity in (1, 2, 3):
            assert client.post("/risk/score", json=signals(velocity_last_hour=velocity)).status_code == 200
        first = client.get("/risk/explain/rs-000001")
        second = client.get("/risk/explain/rs-000002")
        third = client.get("/risk/explain/rs-000003")
    assert first.status_code == 404
    assert second.status_code == 200
    assert third.status_code == 200


def test_environment_thresholds_change_the_score() -> None:
    settings = Settings.from_env(
        {
            "FINCORE_RISK_AMOUNT_RATIO_MEDIUM": "1.0000",
            "FINCORE_RISK_AMOUNT_RATIO_HIGH": "1.2000",
            "FINCORE_RISK_WEIGHT_AMOUNT_HIGH": "40",
        }
    )
    with TestClient(create_app(settings)) as client:
        body = client.post("/risk/score", json=signals(amount="2000.0000")).json()
    assert body["score"] == 40
    assert body["band"] == "medium"
    assert body["reasons"][0]["code"] == "AMOUNT_RATIO_HIGH"
    assert body["reasons"][0]["weight"] == "40.0000"
