from decimal import Decimal

import pytest

from fincore_calc import CalculationError, InvalidRateError, compound_amount, effective_annual_rate, simple_interest


def test_simple_interest_for_a_full_year() -> None:
    assert simple_interest(Decimal("1000.00"), Decimal("0.05"), 365) == Decimal("50.0000")


def test_simple_interest_uses_the_requested_day_count_basis() -> None:
    assert simple_interest(Decimal("1000.00"), Decimal("0.05"), 180, basis_days=360) == Decimal("25.0000")


def test_simple_interest_rounds_only_the_result() -> None:
    assert simple_interest(Decimal("1000.00"), Decimal("0.05"), 1) == Decimal("0.1370")


def test_zero_rate_and_zero_days_produce_zero() -> None:
    assert simple_interest(Decimal("1000"), Decimal("0"), 365) == Decimal("0.0000")
    assert simple_interest(Decimal("1000"), Decimal("0.05"), 0) == Decimal("0.0000")


@pytest.mark.parametrize("days", [-1, 1.5, True])
def test_invalid_day_counts_are_rejected(days: object) -> None:
    with pytest.raises(CalculationError):
        simple_interest(Decimal("100"), Decimal("0.05"), days)  # type: ignore[arg-type]


def test_unsupported_day_count_basis_is_rejected() -> None:
    with pytest.raises(CalculationError):
        simple_interest(Decimal("100"), Decimal("0.05"), 30, basis_days=366)


def test_compound_amount_matches_known_value() -> None:
    assert compound_amount(Decimal("1000"), Decimal("0.12"), 1, compounds_per_year=12) == Decimal("1126.8250")


def test_compound_amount_with_zero_rate_returns_principal() -> None:
    assert compound_amount(Decimal("123.4500"), Decimal("0"), 10) == Decimal("123.4500")


def test_effective_rate_exceeds_nominal_rate() -> None:
    assert effective_annual_rate(Decimal("0.12"), 12) == Decimal("0.1268")


def test_invalid_compounding_frequency_is_rejected() -> None:
    with pytest.raises(CalculationError):
        compound_amount(Decimal("100"), Decimal("0.05"), 1, compounds_per_year=0)


def test_float_rate_is_rejected() -> None:
    with pytest.raises(InvalidRateError):
        simple_interest(Decimal("100"), 0.05, 30)  # type: ignore[arg-type]
