from decimal import Decimal

import pytest

from fincore_calc import CalculationError, ExchangeRate, InvalidRateError, convert, cross_rate


def test_conversion_uses_the_supplied_rate() -> None:
    rate = ExchangeRate(base="INR", quote="USD", rate=Decimal("0.012"))
    assert convert(Decimal("1000.00"), rate) == Decimal("12.0000")


def test_cross_rate_composes_two_rates() -> None:
    inr_usd = ExchangeRate(base="INR", quote="USD", rate=Decimal("0.012"))
    usd_eur = ExchangeRate(base="USD", quote="EUR", rate=Decimal("0.92"))
    assert cross_rate(inr_usd, usd_eur).rate == Decimal("0.01104")
    assert convert(Decimal("1000"), cross_rate(inr_usd, usd_eur)) == Decimal("11.0400")


@pytest.mark.parametrize("code", ["usd", "US", "USDD", 123])
def test_invalid_currency_codes_are_rejected(code: object) -> None:
    with pytest.raises(InvalidRateError):
        ExchangeRate(base=str(code), quote="USD", rate=Decimal("1"))


@pytest.mark.parametrize("rate", [Decimal("0"), Decimal("-1"), 0.5])
def test_invalid_exchange_rates_are_rejected(rate: object) -> None:
    with pytest.raises(InvalidRateError):
        ExchangeRate(base="INR", quote="USD", rate=rate)  # type: ignore[arg-type]


def test_same_base_and_quote_is_rejected() -> None:
    with pytest.raises(InvalidRateError):
        ExchangeRate(base="USD", quote="USD", rate=Decimal("1"))


def test_rates_that_do_not_form_a_chain_are_rejected() -> None:
    first = ExchangeRate(base="INR", quote="USD", rate=Decimal("0.012"))
    second = ExchangeRate(base="EUR", quote="GBP", rate=Decimal("0.85"))
    with pytest.raises(CalculationError):
        cross_rate(first, second)
