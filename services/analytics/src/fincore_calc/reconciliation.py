"""Exact totals and tolerance-based comparison for settlement reconciliation."""

from dataclasses import dataclass
from decimal import Decimal
from typing import Iterable

from .errors import CalculationError
from .money import MONEY_QUANT, parse_money, round_money


@dataclass(frozen=True)
class ReconciliationResult:
    ledger_total: Decimal
    provider_total: Decimal
    difference: Decimal
    within_tolerance: bool


def total(amounts: Iterable[Decimal]) -> Decimal:
    """Sum money values exactly, then round once for presentation."""
    parsed = [parse_money(amount) for amount in amounts]
    return round_money(sum(parsed, Decimal(0)))


def reconcile(
    ledger_total: Decimal,
    provider_total: Decimal,
    tolerance: Decimal = MONEY_QUANT,
) -> ReconciliationResult:
    """Compare two totals using an absolute tolerance in money units."""
    ledger = parse_money(ledger_total)
    provider = parse_money(provider_total)
    limit = parse_money(tolerance)
    if limit < Decimal(0):
        raise CalculationError("tolerance must not be negative")
    difference = abs(ledger - provider)
    return ReconciliationResult(
        ledger_total=ledger,
        provider_total=provider,
        difference=difference,
        within_tolerance=difference <= limit,
    )
