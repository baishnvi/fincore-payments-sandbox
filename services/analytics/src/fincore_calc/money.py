"""Money parsing and rounding.

The database stores money as NUMERIC(..., 4). Python uses Decimal with the same
four-place quantum, so a value cannot be accepted by the API and rejected by the
calculation service (or the other way around).
"""

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext
from typing import Final

from .errors import InvalidMoneyError, PrecisionError

MONEY_QUANT: Final[Decimal] = Decimal("0.0001")
MONEY_LIMIT: Final[Decimal] = Decimal("10000000000000000")
CALCULATION_PRECISION: Final[int] = 50
ZERO: Final[Decimal] = Decimal("0")
ONE: Final[Decimal] = Decimal("1")


def parse_money(value: str | int | Decimal) -> Decimal:
    """Accept an exact user-supplied amount and return it at ledger precision.

    Floats are rejected on purpose: ``Decimal(0.1)`` is not exactly 0.1.
    """
    if isinstance(value, bool) or isinstance(value, float):
        raise InvalidMoneyError("money must be a string, int or Decimal; float is never accepted")
    try:
        amount = Decimal(value)
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise InvalidMoneyError(f"not a valid amount: {value!r}") from exc
    if not amount.is_finite():
        raise InvalidMoneyError("money must be finite")
    # The database domain rejects values at or above this limit. Checking before
    # quantize also keeps Decimal's default 28-digit context out of the picture.
    if abs(amount) >= MONEY_LIMIT:
        raise InvalidMoneyError(f"money must be smaller than {MONEY_LIMIT:f}")
    try:
        quantized = amount.quantize(MONEY_QUANT, rounding=ROUND_HALF_UP)
    except InvalidOperation as exc:
        raise InvalidMoneyError(f"cannot represent {amount} at ledger precision") from exc
    if amount != quantized:
        raise PrecisionError(f"{amount} has more than four decimal places")
    return quantized


def round_money(value: Decimal) -> Decimal:
    """Round a derived value (fee, interest, conversion) to ledger precision."""
    if not isinstance(value, Decimal) or not value.is_finite():
        raise InvalidMoneyError("only a finite Decimal can be rounded to money")
    try:
        with localcontext() as context:
            context.prec = CALCULATION_PRECISION
            return value.quantize(MONEY_QUANT, rounding=ROUND_HALF_UP)
    except InvalidOperation as exc:
        raise InvalidMoneyError(f"cannot round {value} to ledger precision") from exc


def require_non_negative(amount: Decimal) -> Decimal:
    if amount < ZERO:
        raise InvalidMoneyError("amount must not be negative")
    return amount


def require_positive(amount: Decimal) -> Decimal:
    if amount <= ZERO:
        raise InvalidMoneyError("amount must be positive")
    return amount


def format_money(amount: Decimal) -> str:
    """Render an amount with exactly four decimal places, for logs and receipts."""
    try:
        return format(parse_money(amount), "f")
    except InvalidMoneyError as exc:
        raise InvalidMoneyError("cannot format a value that is not valid money") from exc
