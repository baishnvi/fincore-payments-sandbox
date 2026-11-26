from decimal import Decimal

import pytest

from fincore_calc import CalculationError, InvalidMoneyError, InvalidRateError, allocate, allocate_by_percentages


@pytest.mark.parametrize(
    ("total", "weights", "expected"),
    [
        ("0.01", ["1", "1", "1"], ("0.0034", "0.0033", "0.0033")),
        ("0.0002", ["1", "1", "1"], ("0.0001", "0.0001", "0.0000")),
        ("100.00", ["7", "3"], ("70.0000", "30.0000")),
    ],
)
def test_allocation_adds_up_exactly(total: str, weights: list[str], expected: tuple[str, ...]) -> None:
    parts = allocate(Decimal(total), [Decimal(weight) for weight in weights])
    assert parts == tuple(Decimal(value) for value in expected)
    assert sum(parts, Decimal(0)) == Decimal(total)


def test_percentage_allocation_adds_up_exactly() -> None:
    parts = allocate_by_percentages(Decimal("100.00"), [Decimal("0.5"), Decimal("0.3"), Decimal("0.2")])
    assert parts == (Decimal("50.0000"), Decimal("30.0000"), Decimal("20.0000"))


def test_percentages_must_add_up_to_one() -> None:
    with pytest.raises(InvalidRateError):
        allocate_by_percentages(Decimal("100"), [Decimal("0.5"), Decimal("0.4")])


def test_weights_must_be_positive() -> None:
    with pytest.raises(InvalidRateError):
        allocate(Decimal("100"), [Decimal("1"), Decimal("0")])


def test_at_least_one_weight_is_required() -> None:
    with pytest.raises(CalculationError):
        allocate(Decimal("100"), [])


def test_total_must_not_be_negative() -> None:
    with pytest.raises(InvalidMoneyError):
        allocate(Decimal("-1"), [Decimal("1")])


def test_allocation_is_deterministic() -> None:
    weights = [Decimal("1"), Decimal("1"), Decimal("1")]
    assert allocate(Decimal("0.01"), weights) == allocate(Decimal("0.01"), weights)
