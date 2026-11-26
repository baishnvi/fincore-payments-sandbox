"""HTTP routes for calculations and risk scoring.

Route handlers stay thin: validation lives in ``schemas.py``, arithmetic in
``fincore_calc``, risk rules in ``risk.py``, and error mapping in ``errors.py``.
"""

from __future__ import annotations

from typing import Literal, cast

from fastapi import APIRouter, Request
from pydantic import ValidationError

from fincore_calc import FeeRule, amortize, calculate_fee, compound_amount, parse_money, round_money, simple_interest
from fincore_calc.rates import parse_rate

from .errors import BatchLimitError, Problem, problem_from_validation
from .risk import RiskEngine, ScoreStore
from .schemas import (
    AmortizeRequest,
    AmortizeResponse,
    ApiError as ApiErrorModel,
    FeeRequest,
    FeeResponse,
    HealthResponse,
    InterestRequest,
    InterestResponse,
    ReadyResponse,
    RiskBatchItem,
    RiskBatchRequest,
    RiskBatchResponse,
    RiskExplainResponse,
    RiskScoreResponse,
    RiskSignalsRequest,
)
from .settings import RULES_VERSION, Settings

router = APIRouter()


def _settings(request: Request) -> Settings:
    return cast(Settings, request.app.state.settings)


def _engine(request: Request) -> RiskEngine:
    return cast(RiskEngine, request.app.state.risk_engine)


def _store(request: Request) -> ScoreStore:
    return cast(ScoreStore, request.app.state.score_store)


def _item_error(problem: Problem) -> ApiErrorModel:
    return ApiErrorModel(code=problem.code, message=problem.message, field=problem.field)


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Liveness probe: the process is up."""
    return HealthResponse(status="ok", service="fincore-analytics")


@router.get("/ready", response_model=ReadyResponse)
def ready(request: Request) -> ReadyResponse:
    """Readiness probe: show the active thresholds and in-memory limits."""
    settings = _settings(request)
    return ReadyResponse(
        status="ready",
        service="fincore-analytics",
        scoring="deterministic-rules",
        rules_version=RULES_VERSION,
        history_size=settings.history_size,
        batch_max_items=settings.batch_max_items,
        amount_ratio_medium=format(settings.amount_ratio_medium, ".4f"),
        amount_ratio_high=format(settings.amount_ratio_high, ".4f"),
    )


@router.post("/calculations/fee", response_model=FeeResponse)
def fee(body: FeeRequest) -> FeeResponse:
    """Percentage fee with a floor and cap, rounded once at four places."""
    rule = FeeRule(
        percentage=parse_rate(body.percentage),
        minimum=parse_money(body.minimum),
        maximum=None if body.maximum is None else parse_money(body.maximum),
    )
    return FeeResponse.from_result(calculate_fee(parse_money(body.amount), rule))


@router.post("/calculations/interest", response_model=InterestResponse)
def interest(body: InterestRequest) -> InterestResponse:
    """Simple interest (periods = days) or compound interest (periods = years)."""
    principal = parse_money(body.principal)
    annual_rate = parse_rate(body.annual_rate)
    mode: Literal["simple", "compound"] = body.mode
    if mode == "simple":
        value = simple_interest(principal, annual_rate, body.periods, basis_days=body.basis_days)
        balance = round_money(principal + value)
    else:
        balance = compound_amount(
            principal, annual_rate, body.periods, compounds_per_year=body.compounds_per_year
        )
        value = round_money(balance - principal)
    return InterestResponse.build(
        principal=principal,
        annual_rate=body.annual_rate,
        mode=mode,
        periods=body.periods,
        interest=value,
        balance=balance,
    )


@router.post("/calculations/amortize", response_model=AmortizeResponse)
def amortization(body: AmortizeRequest) -> AmortizeResponse:
    """Level-payment schedule whose final instalment clears the balance."""
    result = amortize(parse_money(body.principal), parse_rate(body.annual_rate), body.months)
    return AmortizeResponse.from_result(result)


@router.post("/risk/score", response_model=RiskScoreResponse)
def risk_score(body: RiskSignalsRequest, request: Request) -> RiskScoreResponse:
    """Score one set of caller-supplied signals and retain it for explanation."""
    evaluation = _engine(request).evaluate(body)
    return _store(request).save(evaluation)


@router.post("/risk/batch", response_model=RiskBatchResponse)
def risk_batch(body: RiskBatchRequest, request: Request) -> RiskBatchResponse:
    """Score several items with partial failure.

    Each item is validated and scored independently. One invalid item becomes an
    ``"error"`` entry with the same stable error code as a single request; the
    other items are still scored and stored. The HTTP status stays 200 because
    the batch itself was processed.
    """
    settings = _settings(request)
    if len(body.items) > settings.batch_max_items:
        raise BatchLimitError(settings.batch_max_items)

    engine = _engine(request)
    store = _store(request)
    results: list[RiskBatchItem] = []
    for index, raw in enumerate(body.items):
        try:
            signals = RiskSignalsRequest.model_validate(raw)
        except ValidationError as exc:
            results.append(RiskBatchItem(index=index, status="error", error=_item_error(problem_from_validation(exc))))
            continue
        response = store.save(engine.evaluate(signals))
        results.append(RiskBatchItem(index=index, status="ok", score=response))

    scored = sum(1 for item in results if item.status == "ok")
    return RiskBatchResponse(
        items=results,
        scored_count=scored,
        failed_count=len(results) - scored,
    )


@router.get("/risk/explain/{score_id}", response_model=RiskExplainResponse)
def risk_explain(score_id: str, request: Request) -> RiskExplainResponse:
    """Return a retained score and a sentence explaining every triggered rule."""
    return _store(request).explain(score_id)


__all__ = ["router"]
