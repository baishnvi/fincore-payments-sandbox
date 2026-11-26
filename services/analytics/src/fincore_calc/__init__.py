"""Exact financial calculations for FinCore.

Every public function takes and returns ``Decimal``. Floats are rejected at the
boundary so a rounding bug cannot enter silently.
"""

from .allocation import allocate, allocate_by_percentages
from .amortization import amortize, AmortizationResult, Installment
from .conversion import convert, cross_rate, ExchangeRate
from .errors import CalculationError, InvalidMoneyError, InvalidRateError, PrecisionError
from .fees import calculate_fee, FeeBreakdown, FeeRule
from .interest import compound_amount, effective_annual_rate, simple_interest
from .money import MONEY_QUANT, format_money, parse_money, round_money
from .reconciliation import reconcile, ReconciliationResult, total

__all__ = [
    "AmortizationResult",
    "CalculationError",
    "ExchangeRate",
    "FeeBreakdown",
    "FeeRule",
    "Installment",
    "InvalidMoneyError",
    "InvalidRateError",
    "MONEY_QUANT",
    "PrecisionError",
    "ReconciliationResult",
    "allocate",
    "allocate_by_percentages",
    "amortize",
    "calculate_fee",
    "compound_amount",
    "convert",
    "cross_rate",
    "effective_annual_rate",
    "format_money",
    "parse_money",
    "reconcile",
    "round_money",
    "simple_interest",
    "total",
]
