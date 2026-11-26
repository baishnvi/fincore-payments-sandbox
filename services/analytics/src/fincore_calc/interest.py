"""Interest calculations.

All intermediate arithmetic uses a high Decimal precision so that the only
rounding happens once, when the result is converted back to money.
"""

from decimal import Decimal, localcontext

from .errors import CalculationError
from .money import ZERO, parse_money, require_non_negative, round_money
from .rates import parse_rate

CALCULATION_PRECISION = 50


def simple_interest(
    principal: Decimal,
    annual_rate: Decimal,
    days: int,
    *,
    basis_days: int = 365,
) -> Decimal:
    """Interest on ``principal`` for ``days`` days, simple, at ``annual_rate``."""
    amount = require_non_negative(parse_money(principal))
    rate = parse_rate(annual_rate)
    if isinstance(days, bool) or not isinstance(days, int) or days < 0:
        raise CalculationError("days must be a non-negative integer")
    if basis_days not in (360, 365):
        raise CalculationError("basis_days must be 360 or 365")
    with localcontext() as context:
        context.prec = CALCULATION_PRECISION
        interest = amount * rate * Decimal(days) / Decimal(basis_days)
    return round_money(interest)


def compound_amount(
    principal: Decimal,
    annual_rate: Decimal,
    years: int,
    *,
    compounds_per_year: int = 12,
) -> Decimal:
    """Balance after compounding a nominal annual rate over whole years.

    This is a projection, not a posted balance: it is never written back to the
    ledger without a reversing entry.
    """
    amount = require_non_negative(parse_money(principal))
    rate = parse_rate(annual_rate)
    if isinstance(years, bool) or not isinstance(years, int) or years < 0:
        raise CalculationError("years must be a non-negative integer")
    if compounds_per_year <= 0:
        raise CalculationError("compounds_per_year must be positive")
    with localcontext() as context:
        context.prec = CALCULATION_PRECISION
        periodic = rate / Decimal(compounds_per_year)
        periods = compounds_per_year * years
        result = amount * (Decimal(1) + periodic) ** periods
    return round_money(result)


def effective_annual_rate(nominal_rate: Decimal, compounds_per_year: int = 12) -> Decimal:
    """Effective annual rate for a nominal rate compounded several times a year.

    Returned as a 4-place rate, not as a percentage. Used for disclosures.
    """
    rate = parse_rate(nominal_rate)
    if compounds_per_year <= 0:
        raise CalculationError("compounds_per_year must be positive")
    with localcontext() as context:
        context.prec = CALCULATION_PRECISION
        result = (Decimal(1) + rate / Decimal(compounds_per_year)) ** compounds_per_year - Decimal(1)
    return round_money(result)
