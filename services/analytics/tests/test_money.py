from decimal import Decimal

import pytest

from fincore_calc import InvalidMoneyError, PrecisionError, format_money, parse_money, round_money


def test_parse_money_from_exact_inputs() -> None:
    assert parse_money("12.34") == Decimal("12.3400")
    assert parse_money(12) == Decimal("12.0000")
    assert parse_money(Decimal("0.0001")) == Decimal("0.0001")


@pytest.mark.parametrize("value", [0.1, 0.3, 1.0, True])
def test_parse_money_rejects_binary_and_boolean_values(value: object) -> None:
    with pytest.raises(InvalidMoneyError):
        parse_money(value)  # type: ignore[arg-type]


def test_parse_money_accepts_the_largest_database_amount() -> None:
    assert parse_money("9999999999999999.9999") == Decimal("9999999999999999.9999")


@pytest.mark.parametrize("value", ["10000000000000000", "1E+100", Decimal("1E+100")])
def test_parse_money_rejects_values_outside_the_database_range(value: object) -> None:
    with pytest.raises(InvalidMoneyError):
        parse_money(value)  # type: ignore[arg-type]


def test_parse_money_rejects_more_than_four_decimal_places() -> None:
    with pytest.raises(PrecisionError):
        parse_money("1.23456")


def test_parse_money_allows_insignificant_trailing_zeros() -> None:
    assert parse_money("1.23000") == Decimal("1.2300")


@pytest.mark.parametrize("value", ["NaN", "Infinity", "-Infinity"])
def test_parse_money_rejects_non_finite_values(value: str) -> None:
    with pytest.raises(InvalidMoneyError):
        parse_money(value)


def test_parse_money_rejects_garbage() -> None:
    with pytest.raises(InvalidMoneyError):
        parse_money("twelve")


def test_round_money_uses_half_up_in_both_directions() -> None:
    assert round_money(Decimal("0.00005")) == Decimal("0.0001")
    assert round_money(Decimal("-0.00005")) == Decimal("-0.0001")
    assert round_money(Decimal("1.23444")) == Decimal("1.2344")


def test_round_money_rejects_an_unrepresentable_value() -> None:
    with pytest.raises(InvalidMoneyError):
        round_money(Decimal("1E+100"))


def test_format_money_always_shows_four_places() -> None:
    assert format_money(Decimal("5")) == "5.0000"
    assert format_money(Decimal("0.1")) == "0.1000"


def test_format_money_rejects_invalid_values() -> None:
    with pytest.raises(InvalidMoneyError):
        format_money(Decimal("1.23456"))
