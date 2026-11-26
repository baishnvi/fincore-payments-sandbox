"""Runtime configuration for the risk API.

Every knob has a safe default, so the app starts with no environment setup.
Decimal knobs are parsed through ``fincore_calc.rates.parse_number``: an
environment typo cannot smuggle a float or a non-finite value into scoring.
"""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass
from decimal import Decimal

from fincore_calc.errors import CalculationError
from fincore_calc.rates import parse_number

ENV_PREFIX = "FINCORE_RISK_"
RULES_VERSION = "rules-v1"


class SettingsError(ValueError):
    """An environment variable could not be parsed into a safe setting."""


def _decimal_env(
    source: Mapping[str, str],
    name: str,
    default: str,
    *,
    minimum: Decimal,
    maximum: Decimal | None = None,
    integral: bool = False,
) -> Decimal:
    """Read one finite Decimal setting from the environment."""
    key = ENV_PREFIX + name
    try:
        value = parse_number(source.get(key, default))
    except CalculationError as exc:
        raise SettingsError(f"{key} must be a finite decimal number") from exc
    if value < minimum or (maximum is not None and value > maximum):
        bound = "" if maximum is None else f" and at most {maximum:f}"
        raise SettingsError(f"{key} must be at least {minimum:f} {bound}")
    if integral and value != value.to_integral_value():
        raise SettingsError(f"{key} must be a whole number")
    return value


def _int_env(
    source: Mapping[str, str],
    name: str,
    default: int,
    *,
    minimum: int,
    maximum: int | None = None,
) -> int:
    """Read one integer setting from the environment."""
    key = ENV_PREFIX + name
    try:
        value = int(source.get(key, str(default)))
    except ValueError as exc:
        raise SettingsError(f"{key} must be an integer") from exc
    if value < minimum or (maximum is not None and value > maximum):
        bound = "" if maximum is None else f" and at most {maximum}"
        raise SettingsError(f"{key} must be at least {minimum}{bound}")
    return value


@dataclass(frozen=True, slots=True)
class Settings:
    """Thresholds, rule weights and in-memory limits for the risk API."""

    amount_ratio_medium: Decimal
    amount_ratio_high: Decimal
    velocity_medium: int
    velocity_high: int
    unusual_hour_start: int
    unusual_hour_end: int
    band_medium_min: int
    band_high_min: int
    history_size: int
    batch_max_items: int
    weight_amount_medium: Decimal
    weight_amount_high: Decimal
    weight_velocity_medium: Decimal
    weight_velocity_high: Decimal
    weight_unusual_hour: Decimal
    weight_new_device: Decimal
    weight_cross_border: Decimal
    weight_prior_disputes: Decimal

    @classmethod
    def from_env(cls, environ: Mapping[str, str] | None = None) -> Settings:
        """Build settings from ``os.environ`` (or an injected mapping in tests)."""
        source = os.environ if environ is None else environ
        zero = Decimal("0")
        hundred = Decimal("100")

        settings = cls(
            amount_ratio_medium=_decimal_env(source, "AMOUNT_RATIO_MEDIUM", "1.5000", minimum=zero),
            amount_ratio_high=_decimal_env(source, "AMOUNT_RATIO_HIGH", "2.5000", minimum=zero),
            velocity_medium=_int_env(source, "VELOCITY_MEDIUM", 4, minimum=0),
            velocity_high=_int_env(source, "VELOCITY_HIGH", 8, minimum=0),
            # The unusual window may wrap midnight: 22 -> 06 means [22, 24) + [0, 6).
            unusual_hour_start=_int_env(source, "UNUSUAL_HOUR_START", 22, minimum=0, maximum=23),
            unusual_hour_end=_int_env(source, "UNUSUAL_HOUR_END", 6, minimum=0, maximum=23),
            band_medium_min=_int_env(source, "BAND_MEDIUM_MIN", 30, minimum=0, maximum=100),
            band_high_min=_int_env(source, "BAND_HIGH_MIN", 70, minimum=0, maximum=100),
            history_size=_int_env(source, "HISTORY_SIZE", 50, minimum=1, maximum=1000),
            batch_max_items=_int_env(source, "BATCH_MAX_ITEMS", 100, minimum=1, maximum=1000),
            weight_amount_medium=_decimal_env(
                source, "WEIGHT_AMOUNT_MEDIUM", "15", minimum=zero, maximum=hundred, integral=True
            ),
            weight_amount_high=_decimal_env(
                source, "WEIGHT_AMOUNT_HIGH", "30", minimum=zero, maximum=hundred, integral=True
            ),
            weight_velocity_medium=_decimal_env(
                source, "WEIGHT_VELOCITY_MEDIUM", "10", minimum=zero, maximum=hundred, integral=True
            ),
            weight_velocity_high=_decimal_env(
                source, "WEIGHT_VELOCITY_HIGH", "25", minimum=zero, maximum=hundred, integral=True
            ),
            weight_unusual_hour=_decimal_env(
                source, "WEIGHT_UNUSUAL_HOUR", "10", minimum=zero, maximum=hundred, integral=True
            ),
            weight_new_device=_decimal_env(
                source, "WEIGHT_NEW_DEVICE", "10", minimum=zero, maximum=hundred, integral=True
            ),
            weight_cross_border=_decimal_env(
                source, "WEIGHT_CROSS_BORDER", "10", minimum=zero, maximum=hundred, integral=True
            ),
            weight_prior_disputes=_decimal_env(
                source, "WEIGHT_PRIOR_DISPUTES", "15", minimum=zero, maximum=hundred, integral=True
            ),
        )
        if settings.amount_ratio_high < settings.amount_ratio_medium:
            raise SettingsError("AMOUNT_RATIO_HIGH must not be below AMOUNT_RATIO_MEDIUM")
        if settings.velocity_high < settings.velocity_medium:
            raise SettingsError("VELOCITY_HIGH must not be below VELOCITY_MEDIUM")
        if not 0 <= settings.band_medium_min < settings.band_high_min <= 100:
            raise SettingsError("bands must satisfy 0 <= medium < high <= 100")
        return settings
