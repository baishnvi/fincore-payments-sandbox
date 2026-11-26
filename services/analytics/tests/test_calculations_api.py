"""HTTP tests for the fincore_calc endpoints.

All money values are JSON strings. Expected numbers are written out in full so
a regression in rounding or field order is visible in a review.
"""

import pytest
from fastapi.testclient import TestClient


def test_fee_happy_path_exact_strings(client: TestClient) -> None:
    response = client.post(
        "/calculations/fee",
        json={"amount": "100.0000", "percentage": "0.029", "minimum": "0.5000", "maximum": "5.0000"},
    )
    assert response.status_code == 200
    assert response.json() == {
        "gross": "100.0000",
        "percentage_fee": "2.9000",
        "applied_fee": "2.9000",
        "net": "97.1000",
    }


def test_fee_floor_and_cap_and_zero(client: TestClient) -> None:
    small = client.post(
        "/calculations/fee",
        json={"amount": "1.0000", "percentage": "0.029", "minimum": "0.5000"},
    ).json()
    assert small["applied_fee"] == "0.5000"
    assert small["net"] == "0.5000"

    large = client.post(
        "/calculations/fee",
        json={"amount": "1000.0000", "percentage": "0.029", "maximum": "5.0000"},
    ).json()
    assert large["applied_fee"] == "5.0000"
    assert large["net"] == "995.0000"

    zero = client.post(
        "/calculations/fee",
        json={"amount": "0", "percentage": "0.029", "minimum": "0.5000"},
    ).json()
    assert zero == {"gross": "0.0000", "percentage_fee": "0.0000", "applied_fee": "0.0000", "net": "0.0000"}


def test_simple_interest_exact_strings(client: TestClient) -> None:
    response = client.post(
        "/calculations/interest",
        json={"principal": "1000.0000", "annual_rate": "0.0500", "mode": "simple", "periods": 365},
    )
    assert response.status_code == 200
    assert response.json() == {
        "principal": "1000.0000",
        "annual_rate": "0.0500",
        "mode": "simple",
        "periods": 365,
        "interest": "50.0000",
        "balance": "1050.0000",
    }


def test_compound_interest_exact_strings(client: TestClient) -> None:
    response = client.post(
        "/calculations/interest",
        json={
            "principal": "1000.0000",
            "annual_rate": "0.1200",
            "mode": "compound",
            "periods": 1,
            "compounds_per_year": 12,
        },
    )
    assert response.status_code == 200
    assert response.json() == {
        "principal": "1000.0000",
        "annual_rate": "0.1200",
        "mode": "compound",
        "periods": 1,
        "interest": "126.8250",
        "balance": "1126.8250",
    }


def test_amortization_exact_schedule(client: TestClient) -> None:
    response = client.post(
        "/calculations/amortize",
        json={"principal": "1000.0000", "annual_rate": "0.1200", "months": 3},
    )
    assert response.status_code == 200
    assert response.json() == {
        "payment": "340.0221",
        "total_interest": "20.0664",
        "total_paid": "1020.0664",
        "installments": [
            {"number": 1, "payment": "340.0221", "principal": "330.0221", "interest": "10.0000", "balance": "669.9779"},
            {"number": 2, "payment": "340.0221", "principal": "333.3223", "interest": "6.6998", "balance": "336.6556"},
            {"number": 3, "payment": "340.0222", "principal": "336.6556", "interest": "3.3666", "balance": "0.0000"},
        ],
    }


@pytest.mark.parametrize(
    ("path", "body", "field"),
    [
        ("/calculations/fee", {"amount": 10.5, "percentage": "0.029"}, "amount"),
        (
            "/calculations/interest",
            {"principal": 10.5, "annual_rate": "0.05", "mode": "simple", "periods": 1},
            "principal",
        ),
        ("/calculations/amortize", {"principal": 10.5, "annual_rate": "0.05", "months": 2}, "principal"),
    ],
)
def test_float_amount_rejected(client: TestClient, path: str, body: dict[str, object], field: str) -> None:
    response = client.post(path, json=body)
    assert response.status_code == 422
    assert response.json()["error"] == {
        "code": "INVALID_MONEY",
        "message": f"{field} must be a JSON string; numbers are not accepted",
        "field": field,
    }


def test_integer_amount_rejected(client: TestClient) -> None:
    response = client.post("/calculations/fee", json={"amount": 100, "percentage": "0.029"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_MONEY"


@pytest.mark.parametrize("amount", ["1.23456", "0.00001"])
def test_over_precise_amount_rejected(client: TestClient, amount: str) -> None:
    response = client.post("/calculations/fee", json={"amount": amount, "percentage": "0.029"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "PRECISION_ERROR"


@pytest.mark.parametrize("amount", ["NaN", "Infinity"])
def test_non_finite_amount_rejected(client: TestClient, amount: str) -> None:
    response = client.post("/calculations/fee", json={"amount": amount, "percentage": "0.029"})
    assert response.status_code == 422
    assert response.json()["error"] == {
        "code": "INVALID_MONEY",
        "message": "money must be finite",
        "field": "amount",
    }


@pytest.mark.parametrize(
    ("path", "body", "field"),
    [
        ("/calculations/fee", {"amount": "10.0000", "percentage": 0.029}, "percentage"),
        (
            "/calculations/interest",
            {"principal": "10.0000", "annual_rate": 0.05, "mode": "simple", "periods": 1},
            "annual_rate",
        ),
    ],
)
def test_rate_as_json_number_rejected(client: TestClient, path: str, body: dict[str, object], field: str) -> None:
    response = client.post(path, json=body)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_RATE"
    assert response.json()["error"]["field"] == field


def test_rate_out_of_range_rejected(client: TestClient) -> None:
    response = client.post("/calculations/fee", json={"amount": "10.0000", "percentage": "1.1000"})
    assert response.status_code == 422
    assert response.json()["error"] == {
        "code": "INVALID_RATE",
        "message": "rate must be between 0 and 1",
        "field": "percentage",
    }


def test_extremely_small_rate_rejected(client: TestClient) -> None:
    response = client.post("/calculations/fee", json={"amount": "10.0000", "percentage": "1E-100000"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_RATE"


def test_unknown_field_rejected(client: TestClient) -> None:
    response = client.post(
        "/calculations/fee",
        json={"amount": "10.0000", "percentage": "0.029", "note": "ignore me"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_REQUEST"
    assert response.json()["error"]["field"] == "note"
