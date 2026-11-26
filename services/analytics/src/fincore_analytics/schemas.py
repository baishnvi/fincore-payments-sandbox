"""Pydantic v2 request and response models.

Money and rates cross the HTTP boundary **only as JSON strings**. A validator
calls ``fincore_calc`` on every such field: a JSON number (including ``10`` or
``10.0``) is rejected before any arithmetic happens. Derived money is rendered
with exactly four decimal places, matching the database's NUMERIC(p, 4).
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from fincore_calc import AmortizationResult, FeeBreakdown, parse_money
from fincore_calc.errors import InvalidMoneyError, InvalidRateError
from fincore_calc.money import MONEY_QUANT, format_money, require_positive
from fincore_calc.rates import parse_rate

from .errors import ErrorCode


class ApiModel(BaseModel):
    """Shared model config: no surprise fields, no silent numeric coercion."""

    model_config = ConfigDict(extra="forbid", strict=True)


def money_string(value: object, field: str) -> str:
    """Validate a money field and return its canonical four-place string."""
    if not isinstance(value, str):
        raise InvalidMoneyError(f"{field} must be a JSON string; numbers are not accepted")
    return format_money(parse_money(value))


def rate_string(value: object, field: str) -> str:
    """Validate a rate field and return its canonical four-place string.

    The API limits rates to four places as well: a five-digit rate cannot be
    echoed as a four-place string without changing its meaning.
    """
    if not isinstance(value, str):
        raise InvalidRateError(f"{field} must be a JSON string; numbers are not accepted")
    parsed = parse_rate(value)
    try:
        quantized = parsed.quantize(MONEY_QUANT)
    except InvalidOperation as exc:
        raise InvalidRateError(f"{field} cannot be represented at four decimal places") from exc
    if parsed != quantized:
        raise InvalidRateError(f"{field} must have at most four decimal places")
    return format(quantized, ".4f")


class FeeRequest(ApiModel):
    amount: str
    percentage: str
    minimum: str = "0.0000"
    maximum: str | None = None

    @field_validator("amount", mode="before")
    @classmethod
    def _amount(cls, value: object) -> str:
        return money_string(value, "amount")

    @field_validator("percentage", mode="before")
    @classmethod
    def _percentage(cls, value: object) -> str:
        return rate_string(value, "percentage")

    @field_validator("minimum", mode="before")
    @classmethod
    def _minimum(cls, value: object) -> str:
        return money_string(value, "minimum")

    @field_validator("maximum", mode="before")
    @classmethod
    def _maximum(cls, value: object) -> str | None:
        return None if value is None else money_string(value, "maximum")


class FeeResponse(ApiModel):
    gross: str
    percentage_fee: str
    applied_fee: str
    net: str

    @classmethod
    def from_result(cls, result: FeeBreakdown) -> FeeResponse:
        return cls(
            gross=format_money(result.gross),
            percentage_fee=format_money(result.percentage_fee),
            applied_fee=format_money(result.applied_fee),
            net=format_money(result.net),
        )


class InterestRequest(ApiModel):
    """Simple or compound interest; ``periods`` means days or years by mode."""

    principal: str
    annual_rate: str
    mode: Literal["simple", "compound"]
    periods: int = Field(ge=0)
    basis_days: Literal[360, 365] = 365
    compounds_per_year: int = Field(default=12, ge=1)

    @field_validator("principal", mode="before")
    @classmethod
    def _principal(cls, value: object) -> str:
        return money_string(value, "principal")

    @field_validator("annual_rate", mode="before")
    @classmethod
    def _annual_rate(cls, value: object) -> str:
        return rate_string(value, "annual_rate")


class InterestResponse(ApiModel):
    principal: str
    annual_rate: str
    mode: Literal["simple", "compound"]
    periods: int
    interest: str
    balance: str

    @classmethod
    def build(
        cls,
        *,
        principal: Decimal,
        annual_rate: str,
        mode: Literal["simple", "compound"],
        periods: int,
        interest: Decimal,
        balance: Decimal,
    ) -> InterestResponse:
        return cls(
            principal=format_money(principal),
            annual_rate=annual_rate,
            mode=mode,
            periods=periods,
            interest=format_money(interest),
            balance=format_money(balance),
        )


class InstallmentResponse(ApiModel):
    number: int
    payment: str
    principal: str
    interest: str
    balance: str


class AmortizeRequest(ApiModel):
    principal: str
    annual_rate: str
    months: int = Field(ge=1)

    @field_validator("principal", mode="before")
    @classmethod
    def _principal(cls, value: object) -> str:
        return money_string(value, "principal")

    @field_validator("annual_rate", mode="before")
    @classmethod
    def _annual_rate(cls, value: object) -> str:
        return rate_string(value, "annual_rate")


class AmortizeResponse(ApiModel):
    payment: str
    total_interest: str
    total_paid: str
    installments: list[InstallmentResponse]

    @classmethod
    def from_result(cls, result: AmortizationResult) -> AmortizeResponse:
        return cls(
            payment=format_money(result.payment),
            total_interest=format_money(result.total_interest),
            total_paid=format_money(result.total_paid),
            installments=[
                InstallmentResponse(
                    number=item.number,
                    payment=format_money(item.payment),
                    principal=format_money(item.principal),
                    interest=format_money(item.interest),
                    balance=format_money(item.balance),
                )
                for item in result.installments
            ],
        )


class RiskSignalsRequest(ApiModel):
    """Caller-supplied signals. Nothing here reads the clock or an external API."""

    amount: str
    average_balance: str
    velocity_last_hour: int = Field(ge=0)
    hour: int = Field(ge=0, le=23)
    new_device: bool = False
    cross_border: bool = False
    prior_disputes: int = Field(default=0, ge=0)

    @field_validator("amount", mode="before")
    @classmethod
    def _amount(cls, value: object) -> str:
        return money_string(value, "amount")

    @field_validator("average_balance", mode="before")
    @classmethod
    def _average_balance(cls, value: object) -> str:
        text = money_string(value, "average_balance")
        require_positive(parse_money(text))
        return text


class RiskReason(ApiModel):
    """One triggered rule: a stable code, a sentence, and its point weight."""

    code: str
    detail: str
    weight: str
    points: int


class RiskScoreResponse(ApiModel):
    score_id: str
    score: int = Field(ge=0, le=100)
    band: Literal["low", "medium", "high"]
    amount_ratio: str
    reasons: list[RiskReason]
    rules_version: str


class RiskBatchRequest(ApiModel):
    """Raw items are validated one by one so one bad item cannot drop the batch."""

    items: list[object] = Field(min_length=1)


class ApiError(ApiModel):
    code: ErrorCode
    message: str
    field: str | None = None


class RiskBatchItem(ApiModel):
    index: int
    status: Literal["ok", "error"]
    score: RiskScoreResponse | None = None
    error: ApiError | None = None


class RiskBatchResponse(ApiModel):
    items: list[RiskBatchItem]
    scored_count: int
    failed_count: int


class RiskExplainResponse(ApiModel):
    score: RiskScoreResponse
    summary: str


class HealthResponse(ApiModel):
    status: Literal["ok"]
    service: Literal["fincore-analytics"]


class ReadyResponse(ApiModel):
    status: Literal["ready"]
    service: Literal["fincore-analytics"]
    scoring: Literal["deterministic-rules"]
    rules_version: str
    history_size: int
    batch_max_items: int
    amount_ratio_medium: str
    amount_ratio_high: str


class ErrorEnvelope(ApiModel):
    error: ApiError


__all__ = [
    "AmortizeRequest",
    "AmortizeResponse",
    "ApiError",
    "ApiModel",
    "ErrorEnvelope",
    "FeeRequest",
    "FeeResponse",
    "HealthResponse",
    "InstallmentResponse",
    "InterestRequest",
    "InterestResponse",
    "ReadyResponse",
    "RiskBatchItem",
    "RiskBatchRequest",
    "RiskBatchResponse",
    "RiskExplainResponse",
    "RiskReason",
    "RiskScoreResponse",
    "RiskSignalsRequest",
    "money_string",
    "rate_string",
]
