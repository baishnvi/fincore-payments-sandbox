from decimal import Decimal

import pytest

from fincore_calc import CalculationError, amortize


def test_schedule_clears_the_balance_exactly() -> None:
    result = amortize(Decimal("1200.00"), Decimal("0.12"), 12)
    assert len(result.installments) == 12
    assert result.installments[-1].balance == Decimal("0.0000")


def test_schedule_totals_are_self_consistent() -> None:
    result = amortize(Decimal("1200.00"), Decimal("0.12"), 12)
    assert result.total_paid == Decimal("1200.00") + result.total_interest
    assert result.total_paid == sum((item.payment for item in result.installments), Decimal(0))
    for item in result.installments:
        assert item.payment == item.principal + item.interest


def test_interest_is_calculated_on_the_opening_balance() -> None:
    result = amortize(Decimal("1200.00"), Decimal("0.12"), 12)
    first = result.installments[0]
    assert first.interest == Decimal("12.0000")
    assert first.principal == result.payment - first.interest


def test_zero_interest_plan_distributes_the_residue_in_the_last_instalment() -> None:
    result = amortize(Decimal("100.00"), Decimal("0"), 3)
    assert [item.payment for item in result.installments] == [
        Decimal("33.3333"),
        Decimal("33.3333"),
        Decimal("33.3334"),
    ]
    assert result.total_interest == Decimal("0.0000")


def test_zero_principal_has_no_instalments() -> None:
    result = amortize(Decimal("0"), Decimal("0.05"), 12)
    assert result.installments == ()
    assert result.total_paid == Decimal("0.0000")


@pytest.mark.parametrize("months", [0, -1, 1.5, True])
def test_invalid_month_counts_are_rejected(months: object) -> None:
    with pytest.raises(CalculationError):
        amortize(Decimal("100"), Decimal("0.05"), months)  # type: ignore[arg-type]
