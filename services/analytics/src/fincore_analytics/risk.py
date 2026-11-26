"""Deterministic, explainable risk scoring.

This is a **rule engine, not machine learning**. There is no trained model, no
external data provider and no server clock: the caller supplies every signal
(including the hour). Given the same input and settings, the score is identical
on every run, which makes a live review and the test suite straightforward.

All arithmetic is ``Decimal``. Weights are whole points in settings, so each
reason's ``points`` adds up exactly to the reported score (capped at 100).
"""

from __future__ import annotations

import threading
from dataclasses import dataclass
from decimal import Decimal, localcontext
from typing import Literal

from fincore_calc import parse_money
from fincore_calc.money import CALCULATION_PRECISION, format_money

from .errors import ScoreNotFoundError
from .schemas import RiskExplainResponse, RiskReason, RiskScoreResponse, RiskSignalsRequest
from .settings import RULES_VERSION, Settings

MAX_SCORE = 100


def _fixed(value: Decimal) -> str:
    """Render a Decimal with exactly four places for JSON."""
    return format(value, ".4f")


def _within_window(hour: int, start: int, end: int) -> bool:
    """Is ``hour`` inside [start, end)? A start after end wraps midnight."""
    if start == end:
        return False
    if start < end:
        return start <= hour < end
    return hour >= start or hour < end


@dataclass(frozen=True, slots=True)
class RuleHit:
    """A triggered rule, before it is rendered for the API."""

    code: str
    detail: str
    weight: Decimal


@dataclass(frozen=True, slots=True)
class RiskEvaluation:
    """The pure result of applying rules to one set of signals."""

    score: int
    band: Literal["low", "medium", "high"]
    amount_ratio: Decimal
    reasons: list[RiskReason]

    def to_response(self, score_id: str) -> RiskScoreResponse:
        return RiskScoreResponse(
            score_id=score_id,
            score=self.score,
            band=self.band,
            amount_ratio=_fixed(self.amount_ratio),
            reasons=self.reasons,
            rules_version=RULES_VERSION,
        )


class RiskEngine:
    """Apply configured rules to validated requests."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def evaluate(self, request: RiskSignalsRequest) -> RiskEvaluation:
        settings = self._settings
        amount = parse_money(request.amount)
        average = parse_money(request.average_balance)
        with localcontext() as context:
            context.prec = CALCULATION_PRECISION
            ratio = amount / average

        hits: list[RuleHit] = []
        ratio_text = _fixed(ratio)
        amount_text = format_money(amount)
        average_text = format_money(average)
        if ratio >= settings.amount_ratio_high:
            hits.append(
                RuleHit(
                    code="AMOUNT_RATIO_HIGH",
                    detail=(
                        f"amount {amount_text} is {ratio_text}x the average balance "
                        f"{average_text} (high threshold "
                        f"{_fixed(settings.amount_ratio_high)}x)"
                    ),
                    weight=settings.weight_amount_high,
                )
            )
        elif ratio >= settings.amount_ratio_medium:
            hits.append(
                RuleHit(
                    code="AMOUNT_RATIO_MEDIUM",
                    detail=(
                        f"amount {amount_text} is {ratio_text}x the average balance "
                        f"{average_text} (medium threshold "
                        f"{_fixed(settings.amount_ratio_medium)}x)"
                    ),
                    weight=settings.weight_amount_medium,
                )
            )

        velocity = request.velocity_last_hour
        if velocity >= settings.velocity_high:
            hits.append(
                RuleHit(
                    code="VELOCITY_HIGH",
                    detail=(
                        f"{velocity} transactions in the last hour "
                        f"(high threshold {settings.velocity_high})"
                    ),
                    weight=settings.weight_velocity_high,
                )
            )
        elif velocity >= settings.velocity_medium:
            hits.append(
                RuleHit(
                    code="VELOCITY_MEDIUM",
                    detail=(
                        f"{velocity} transactions in the last hour "
                        f"(medium threshold {settings.velocity_medium})"
                    ),
                    weight=settings.weight_velocity_medium,
                )
            )

        if _within_window(request.hour, settings.unusual_hour_start, settings.unusual_hour_end):
            hits.append(
                RuleHit(
                    code="UNUSUAL_HOUR",
                    detail=(
                        f"hour {request.hour:02d} is outside the normal window "
                        f"{settings.unusual_hour_start:02d}:00-{settings.unusual_hour_end:02d}:00"
                    ),
                    weight=settings.weight_unusual_hour,
                )
            )
        if request.new_device:
            hits.append(
                RuleHit(
                    code="NEW_DEVICE",
                    detail="the device has not been seen before for this account",
                    weight=settings.weight_new_device,
                )
            )
        if request.cross_border:
            hits.append(
                RuleHit(
                    code="CROSS_BORDER",
                    detail="the transaction is flagged as cross-border",
                    weight=settings.weight_cross_border,
                )
            )
        if request.prior_disputes >= 1:
            hits.append(
                RuleHit(
                    code="PRIOR_DISPUTES",
                    detail=f"{request.prior_disputes} previous dispute(s) on this account",
                    weight=settings.weight_prior_disputes,
                )
            )

        reasons = [
            RiskReason(
                code=hit.code,
                detail=hit.detail,
                weight=_fixed(hit.weight),
                points=int(hit.weight),
            )
            for hit in hits
        ]
        total = sum((hit.weight for hit in hits), Decimal("0"))
        score = min(MAX_SCORE, int(total))
        band = self._band(score)
        return RiskEvaluation(score=score, band=band, amount_ratio=ratio, reasons=reasons)

    def _band(self, score: int) -> Literal["low", "medium", "high"]:
        settings = self._settings
        if score >= settings.band_high_min:
            return "high"
        if score >= settings.band_medium_min:
            return "medium"
        return "low"


def summarize(response: RiskScoreResponse) -> str:
    """Build the human-readable sentence returned by the explain endpoint."""
    header = f"score {response.score}/100 ({response.band}): "
    if not response.reasons:
        return header + "no rules triggered."
    parts = [f"{reason.detail} (+{reason.points})" for reason in response.reasons]
    return header + "; ".join(parts) + "."


@dataclass(frozen=True, slots=True)
class StoredScore:
    """A score kept in memory with its ready-made explanation."""

    response: RiskScoreResponse
    summary: str


class ScoreStore:
    """Keep the last N scores for ``GET /risk/explain/{score_id}``.

    This is process-local memory: it resets on restart and is not shared between
    workers. IDs are sequential, which keeps tests and demos deterministic.
    """

    def __init__(self, capacity: int) -> None:
        self._capacity = capacity
        self._records: dict[str, StoredScore] = {}
        self._counter = 0
        self._lock = threading.Lock()

    def save(self, evaluation: RiskEvaluation) -> RiskScoreResponse:
        with self._lock:
            self._counter += 1
            score_id = f"rs-{self._counter:06d}"
            response = evaluation.to_response(score_id)
            self._records[score_id] = StoredScore(response=response, summary=summarize(response))
            while len(self._records) > self._capacity:
                oldest_id = next(iter(self._records))
                del self._records[oldest_id]
            return response

    def explain(self, score_id: str) -> RiskExplainResponse:
        with self._lock:
            stored = self._records.get(score_id)
        if stored is None:
            raise ScoreNotFoundError(score_id)
        return RiskExplainResponse(score=stored.response, summary=stored.summary)
