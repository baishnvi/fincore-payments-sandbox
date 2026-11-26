from decimal import Decimal

import pytest

from fincore_calc import CalculationError, InvalidMoneyError, reconcile, total


def test_total_sums_many_small_amounts_without_drift() -> None:
    assert total([Decimal("0.1000")] * 10) == Decimal("1.0000")
    assert total([Decimal("0.0001")] * 3) == Decimal("0.0003")


def test_matching_totals_are_within_tolerance() -> None:
    result = reconcile(Decimal("100.0000"), Decimal("100.0000"))
    assert result.difference == Decimal("0.0000")
    assert result.within_tolerance is True


def test_difference_is_absolute_and_inclusive_at_the_boundary() -> None:
    at_limit = reconcile(Decimal("100.0000"), Decimal("100.0001"))
    beyond = reconcile(Decimal("100.0000"), Decimal("100.0002"))
    assert at_limit.difference == Decimal("0.0001")
    assert at_limit.within_tolerance is True
    assert beyond.within_tolerance is False
    assert reconcile(Decimal("99.9999"), Decimal("100.0000")).difference == Decimal("0.0001")


def test_custom_tolerance_is_honoured() -> None:
    result = reconcile(Decimal("100"), Decimal("100.50"), tolerance=Decimal("1.00"))
    assert result.within_tolerance is True


def test_negative_tolerance_is_rejected() -> None:
    with pytest.raises(CalculationError):
        reconcile(Decimal("100"), Decimal("100"), tolerance=Decimal("-0.0001"))


def test_invalid_money_is_rejected() -> None:
    with pytest.raises(InvalidMoneyError):
        reconcile(Decimal("1.23456"), Decimal("1"))
