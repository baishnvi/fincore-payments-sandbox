"""Level-payment loan schedules.

The last instalment absorbs any rounding residue, so the final balance is
exactly zero and the instalments add up to principal plus interest.
"""

from dataclasses import dataclass
from decimal import Decimal, localcontext

from .errors import CalculationError
from .money import ZERO, parse_money, require_non_negative, round_money
from .rates import parse_rate

CALCULATION_PRECISION = 50


@dataclass(frozen=True)
class Installment:
    number: int
    payment: Decimal
    principal: Decimal
    interest: Decimal
    balance: Decimal


@dataclass(frozen=True)
class AmortizationResult:
    payment: Decimal
    installments: tuple[Installment, ...]
    total_interest: Decimal
    total_paid: Decimal


def amortize(principal: Decimal, annual_rate: Decimal, months: int) -> AmortizationResult:
    """Build a monthly amortization schedule for a loan or instalment plan."""
    balance = require_non_negative(parse_money(principal))
    rate = parse_rate(annual_rate)
    if isinstance(months, bool) or not isinstance(months, int) or months <= 0:
        raise CalculationError("months must be a positive integer")
    if balance == ZERO:
        return AmortizationResult(
            payment=ZERO,
            installments=(),
            total_interest=ZERO,
            total_paid=ZERO,
        )

    with localcontext() as context:
        context.prec = CALCULATION_PRECISION
        monthly_rate = rate / Decimal(12)
        if monthly_rate == ZERO:
            payment = round_money(balance / Decimal(months))
        else:
            payment = round_money(
                balance
                * monthly_rate
                / (Decimal(1) - (Decimal(1) + monthly_rate) ** Decimal(-months))
            )
    if payment <= ZERO:
        raise CalculationError("payment rounds to zero; reduce months or increase principal")

    installments: list[Installment] = []
    total_interest = ZERO
    for number in range(1, months + 1):
        with localcontext() as context:
            context.prec = CALCULATION_PRECISION
            interest = round_money(balance * monthly_rate)
        if number == months:
            principal_part = balance
            this_payment = round_money(balance + interest)
        else:
            principal_part = round_money(payment - interest)
            if principal_part <= ZERO:
                raise CalculationError("payment does not cover interest; schedule cannot amortize")
            this_payment = round_money(interest + principal_part)
        balance = round_money(balance - principal_part)
        total_interest = round_money(total_interest + interest)
        installments.append(
            Installment(
                number=number,
                payment=this_payment,
                principal=principal_part,
                interest=interest,
                balance=balance,
            )
        )

    return AmortizationResult(
        payment=payment,
        installments=tuple(installments),
        total_interest=total_interest,
        total_paid=round_money(sum((item.payment for item in installments), ZERO)),
    )
