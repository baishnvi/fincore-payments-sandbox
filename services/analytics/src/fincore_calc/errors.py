"""Typed errors for the calculation package."""


class CalculationError(ValueError):
    """Base class for invalid calculation input."""


class InvalidMoneyError(CalculationError):
    """An amount is not a valid monetary value."""


class PrecisionError(InvalidMoneyError):
    """An amount has more decimal places than the ledger allows."""


class InvalidRateError(CalculationError):
    """A rate is not finite or is outside its allowed range."""
