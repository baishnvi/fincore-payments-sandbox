"""Shared validation for rates and weights."""

from decimal import Decimal, InvalidOperation

from .errors import InvalidRateError
from .money import ONE, ZERO


def parse_number(value: str | int | Decimal) -> Decimal:
    """Parse a finite Decimal from a non-float input."""
    if isinstance(value, bool) or isinstance(value, float):
        raise InvalidRateError("rates must be strings, ints or Decimals; float is never accepted")
    try:
        parsed = Decimal(value)
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise InvalidRateError(f"not a valid rate: {value!r}") from exc
    if not parsed.is_finite():
        raise InvalidRateError("rate must be finite")
    return parsed


def parse_rate(value: str | int | Decimal) -> Decimal:
    """Parse a rate in the inclusive range 0..1."""
    parsed = parse_number(value)
    if parsed < ZERO or parsed > ONE:
        raise InvalidRateError("rate must be between 0 and 1")
    return parsed


def parse_positive(value: str | int | Decimal) -> Decimal:
    """Parse a strictly positive number, used for weights and exchange rates."""
    parsed = parse_number(value)
    if parsed <= ZERO:
        raise InvalidRateError("value must be positive")
    return parsed
