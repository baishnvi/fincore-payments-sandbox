"""Exact allocation of an amount by weights.

A naive ``amount * percentage`` per recipient can lose or create a fraction of
a unit. The largest-remainder method distributes the rounding residue one unit
at a time, so the parts always add up to the original amount.
"""

from decimal import Decimal, ROUND_FLOOR, localcontext
from typing import Sequence

from .errors import CalculationError, InvalidRateError
from .money import MONEY_QUANT, ZERO, parse_money, require_non_negative
from .rates import parse_positive

CALCULATION_PRECISION = 50


def allocate(total: Decimal, weights: Sequence[Decimal]) -> tuple[Decimal, ...]:
    """Split ``total`` proportionally to ``weights``, with no residue.

    Ties are broken by position, so the same input always gives the same split.
    """
    amount = require_non_negative(parse_money(total))
    if not weights:
        raise CalculationError("at least one weight is required")
    parsed_weights = [parse_positive(weight) for weight in weights]
    with localcontext() as context:
        context.prec = CALCULATION_PRECISION
        weight_total = sum(parsed_weights, ZERO)
        shares = [amount * weight / weight_total for weight in parsed_weights]

    units = [int((share / MONEY_QUANT).to_integral_value(rounding=ROUND_FLOOR)) for share in shares]
    residue = int(amount / MONEY_QUANT) - sum(units)
    order = sorted(
        range(len(shares)),
        key=lambda index: (shares[index] - units[index] * MONEY_QUANT, -index),
        reverse=True,
    )
    for index in order[:residue]:
        units[index] += 1
    return tuple(Decimal(unit) * MONEY_QUANT for unit in units)


def allocate_by_percentages(total: Decimal, percentages: Sequence[Decimal]) -> tuple[Decimal, ...]:
    """Split ``total`` by percentages that must add up to exactly one."""
    parsed = [parse_positive(value) for value in percentages]
    if sum(parsed, ZERO) != Decimal(1):
        raise InvalidRateError("percentages must add up to exactly 1")
    return allocate(total, parsed)
