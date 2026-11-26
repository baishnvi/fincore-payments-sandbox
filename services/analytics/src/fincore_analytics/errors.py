"""Stable HTTP error codes for the analytics API.

``fincore_calc`` exceptions are typed. Routes and request validators let them
propagate; these handlers turn them into a small, stable JSON envelope::

    {"error": {"code": "PRECISION_ERROR", "message": "...", "field": "amount"}}

The same mapping is reused for per-item errors in a batch response, so a
client can handle one error shape everywhere.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from fincore_calc.errors import CalculationError, InvalidMoneyError, InvalidRateError, PrecisionError


class ErrorCode(StrEnum):
    """Codes visible to API clients. Changing one would be a breaking change."""

    INVALID_REQUEST = "INVALID_REQUEST"
    INVALID_MONEY = "INVALID_MONEY"
    PRECISION_ERROR = "PRECISION_ERROR"
    INVALID_RATE = "INVALID_RATE"
    INVALID_CALCULATION = "INVALID_CALCULATION"
    SCORE_NOT_FOUND = "SCORE_NOT_FOUND"
    BATCH_TOO_LARGE = "BATCH_TOO_LARGE"


@dataclass(frozen=True, slots=True)
class Problem:
    """A normalised error before it is rendered as JSON."""

    code: ErrorCode
    message: str
    field: str | None = None
    status_code: int = 422

    def payload(self) -> dict[str, object]:
        return {
            "error": {
                "code": self.code.value,
                "message": self.message,
                "field": self.field,
            }
        }

    def response(self) -> JSONResponse:
        return JSONResponse(status_code=self.status_code, content=self.payload())


class ApiProblem(Exception):
    """An error raised deliberately by a route."""

    def __init__(self, problem: Problem) -> None:
        super().__init__(problem.message)
        self.problem = problem


class ScoreNotFoundError(ApiProblem):
    def __init__(self, score_id: str) -> None:
        super().__init__(
            Problem(
                code=ErrorCode.SCORE_NOT_FOUND,
                message=f"unknown score_id: {score_id}",
                field="score_id",
                status_code=404,
            )
        )


class BatchLimitError(ApiProblem):
    def __init__(self, limit: int) -> None:
        super().__init__(
            Problem(
                code=ErrorCode.BATCH_TOO_LARGE,
                message=f"batch must contain at most {limit} items",
                field="items",
            )
        )


def code_for(exc: CalculationError) -> ErrorCode:
    """Map a calculation exception to its public code (most specific first)."""
    if isinstance(exc, PrecisionError):
        return ErrorCode.PRECISION_ERROR
    if isinstance(exc, InvalidMoneyError):
        return ErrorCode.INVALID_MONEY
    if isinstance(exc, InvalidRateError):
        return ErrorCode.INVALID_RATE
    return ErrorCode.INVALID_CALCULATION


def _field_from_loc(loc: tuple[object, ...] | list[object]) -> str | None:
    """Turn Pydantic's location tuple into a short field name."""
    parts = [str(item) for item in loc if item not in ("body", "query", "path")]
    return ".".join(parts) or None


def problem_from_error(exc: Exception, field: str | None = None) -> Problem:
    """Normalise an exception raised while validating one batch item."""
    if isinstance(exc, ApiProblem):
        return exc.problem
    if isinstance(exc, CalculationError):
        return Problem(code_for(exc), str(exc), field)
    return Problem(ErrorCode.INVALID_REQUEST, str(exc) or "invalid request", field)


def problem_from_validation(exc: ValidationError) -> Problem:
    """Read the stable code out of a Pydantic validation error.

    Validators re-raise ``fincore_calc`` exceptions. Pydantic wraps them in a
    ``ValidationError`` but keeps the original in ``ctx["error"]``, so the
    precise code survives the HTTP boundary.
    """
    details = exc.errors()
    if not details:
        return Problem(ErrorCode.INVALID_REQUEST, "invalid request")
    detail = details[0]
    field = _field_from_loc(detail["loc"])
    original = detail.get("ctx", {}).get("error")
    if isinstance(original, CalculationError):
        return Problem(code_for(original), str(original), field)
    message = str(detail.get("msg", "invalid request"))
    prefix = "Value error, "
    if message.startswith(prefix):
        message = message[len(prefix) :]
    return Problem(ErrorCode.INVALID_REQUEST, message, field)


def register_exception_handlers(app: FastAPI) -> None:
    """Install the three handlers used by the API."""

    @app.exception_handler(RequestValidationError)
    async def request_validation_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
        return problem_from_validation(exc).response()

    @app.exception_handler(CalculationError)
    async def calculation_handler(_: Request, exc: CalculationError) -> JSONResponse:
        return problem_from_error(exc).response()

    @app.exception_handler(ApiProblem)
    async def api_problem_handler(_: Request, exc: ApiProblem) -> JSONResponse:
        return exc.problem.response()
