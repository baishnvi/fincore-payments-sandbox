"""Fee calculation with a percentage, a floor and an optional cap."""

from dataclasses import dataclass
from decimal import Decimal, localcontext

from .errors import CalculationError, InvalidRateError
from .money import CALCULATION_PRECISION, ZERO, parse_money, require_non_negative, round_money
from .rates import parse_rate


@dataclass(frozen=True)
class FeeRule:
    """A percentage fee bounded by an inclusive minimum and maximum.

    ``percentage`` is a fraction, so Decimal("0.029") means 2.9%.
    """

    percentage: Decimal
    minimum: Decimal = ZERO
    maximum: Decimal | None = None

    def __post_init__(self) -> None:
        percentage = parse_rate(self.percentage)
        minimum = require_non_negative(parse_money(self.minimum))
        maximum = (
            None if self.maximum is None else require_non_negative(parse_money(self.maximum))
        )
        if maximum is not None and maximum < minimum:
            raise InvalidRateError("fee maximum must not be below the minimum")
        object.__setattr__(self, "percentage", percentage)
        object.__setattr__(self, "minimum", minimum)
        object.__setattr__(self, "maximum", maximum)


@dataclass(frozen=True)
class FeeBreakdown:
    gross: Decimal
    percentage_fee: Decimal
    applied_fee: Decimal
    net: Decimal


def calculate_fee(amount: Decimal, rule: FeeRule) -> FeeBreakdown:
    """Calculate a fee and the amount that remains after it.

    The percentage is computed with full Decimal precision and rounded once, at
    the end. Applying the floor and cap afterwards keeps the result inside the
    rule's bounds even at very small or very large amounts.
    """
    gross = require_non_negative(parse_money(amount))
    if gross == ZERO:
        return FeeBreakdown(gross=ZERO, percentage_fee=ZERO, applied_fee=ZERO, net=ZERO)
    with localcontext() as context:
        context.prec = CALCULATION_PRECISION
        percentage_fee = round_money(gross * rule.percentage)
        applied = max(rule.minimum, percentage_fee)
        if rule.maximum is not None:
            applied = min(applied, rule.maximum)
        if applied > gross:
            raise CalculationError("fee exceeds the gross amount")
        return FeeBreakdown(
            gross=gross,
            percentage_fee=percentage_fee,
            applied_fee=applied,
            net=round_money(gross - applied),
        )
