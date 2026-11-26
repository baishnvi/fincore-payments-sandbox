"""Currency conversion using explicit Decimal rates.

Rates are supplied by the caller, never fetched here. A rate table is external
data, so a missing quote must be an obvious error rather than a silent 1:1.
"""

import re
from dataclasses import dataclass
from decimal import Decimal, localcontext

from .errors import CalculationError, InvalidRateError
from .money import parse_money, require_non_negative, round_money
from .rates import parse_positive

CURRENCY_PATTERN = re.compile(r"^[A-Z]{3}$")
CALCULATION_PRECISION = 50


def validate_currency(code: str) -> str:
    if not isinstance(code, str) or CURRENCY_PATTERN.fullmatch(code) is None:
        raise InvalidRateError("currency code must be three upper-case letters")
    return code


@dataclass(frozen=True)
class ExchangeRate:
    """One unit of ``base`` is worth ``rate`` units of ``quote``."""

    base: str
    quote: str
    rate: Decimal

    def __post_init__(self) -> None:
        object.__setattr__(self, "base", validate_currency(self.base))
        object.__setattr__(self, "quote", validate_currency(self.quote))
        object.__setattr__(self, "rate", parse_positive(self.rate))
        if self.base == self.quote:
            raise InvalidRateError("base and quote currency must differ")


def convert(amount: Decimal, rate: ExchangeRate) -> Decimal:
    """Convert an amount from the rate's base currency into its quote currency."""
    value = require_non_negative(parse_money(amount))
    with localcontext() as context:
        context.prec = CALCULATION_PRECISION
        converted = value * rate.rate
    return round_money(converted)


def cross_rate(first: ExchangeRate, second: ExchangeRate) -> ExchangeRate:
    """Compose two rates that share a currency, for example INR/USD and USD/EUR."""
    if first.quote != second.base:
        raise CalculationError("rates do not form a chain")
    with localcontext() as context:
        context.prec = CALCULATION_PRECISION
        combined = first.rate * second.rate
    return ExchangeRate(base=first.base, quote=second.quote, rate=combined)
