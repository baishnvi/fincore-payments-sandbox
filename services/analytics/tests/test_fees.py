from decimal import Decimal

import pytest

from fincore_calc import CalculationError, FeeRule, InvalidMoneyError, InvalidRateError, calculate_fee


def test_fee_is_rounded_once_at_ledger_precision() -> None:
    rule = FeeRule(percentage=Decimal("0.029"))
    result = calculate_fee(Decimal("10.00"), rule)
    assert result.percentage_fee == Decimal("0.2900")
    assert result.applied_fee == Decimal("0.2900")
    assert result.net == Decimal("9.7100")


def test_half_cent_rounds_up_not_down() -> None:
    rule = FeeRule(percentage=Decimal("0.005"))
    assert calculate_fee(Decimal("0.01"), rule).applied_fee == Decimal("0.0001")


def test_minimum_fee_applies_to_small_amounts() -> None:
    rule = FeeRule(percentage=Decimal("0.029"), minimum=Decimal("0.10"))
    result = calculate_fee(Decimal("1.00"), rule)
    assert result.percentage_fee == Decimal("0.0290")
    assert result.applied_fee == Decimal("0.1000")
    assert result.net == Decimal("0.9000")


def test_maximum_fee_applies_to_large_amounts() -> None:
    rule = FeeRule(percentage=Decimal("0.029"), maximum=Decimal("5.00"))
    result = calculate_fee(Decimal("1000.00"), rule)
    assert result.percentage_fee == Decimal("29.0000")
    assert result.applied_fee == Decimal("5.0000")
    assert result.net == Decimal("995.0000")


def test_zero_amount_produces_zero_fee() -> None:
    rule = FeeRule(percentage=Decimal("0.029"), minimum=Decimal("0.10"))
    assert calculate_fee(Decimal("0"), rule).applied_fee == Decimal("0.0000")


def test_largest_database_amount_uses_decimal_precision() -> None:
    rule = FeeRule(percentage=Decimal("0.029"))
    result = calculate_fee(Decimal("9999999999999999.9999"), rule)
    assert result.percentage_fee == Decimal("290000000000000.0000")
    assert result.applied_fee == Decimal("290000000000000.0000")
    assert result.net == Decimal("9709999999999999.9999")


def test_fee_larger_than_gross_is_rejected() -> None:
    rule = FeeRule(percentage=Decimal("0"), minimum=Decimal("20.00"))
    with pytest.raises(CalculationError):
        calculate_fee(Decimal("10.00"), rule)


@pytest.mark.parametrize("percentage", [Decimal("-0.01"), Decimal("1.01"), 0.1])
def test_invalid_percentages_are_rejected(percentage: object) -> None:
    with pytest.raises(InvalidRateError):
        FeeRule(percentage=percentage)  # type: ignore[arg-type]


def test_maximum_below_minimum_is_rejected() -> None:
    with pytest.raises(InvalidRateError):
        FeeRule(percentage=Decimal("0.1"), minimum=Decimal("5"), maximum=Decimal("1"))


@pytest.mark.parametrize("field", ["minimum", "maximum"])
def test_negative_fee_bounds_are_rejected(field: str) -> None:
    with pytest.raises(InvalidMoneyError):
        FeeRule(**{"percentage": Decimal("0.1"), field: Decimal("-0.01")})  # type: ignore[arg-type]


def test_negative_amount_is_rejected() -> None:
    with pytest.raises(InvalidMoneyError):
        calculate_fee(Decimal("-1"), FeeRule(percentage=Decimal("0.1")))
