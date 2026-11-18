"""On-demand recommendation pipeline; no storage, scheduling, or budget writes."""

import json
from datetime import datetime, timezone
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BeforeValidator, ConfigDict, Field, field_validator

from app.daily_recommendation_candidates import generate_daily_candidates
from app.daily_spending_analysis import DailyAllowancePlan, analyze_daily_snapshot
from app.recommendation_candidates import generate_candidates
from app.recommendation_service import MAX_CANDIDATES, LLMRecommendationService, RecommendationAdvice
from app.spending_analysis import BudgetSnapshot, SnapshotModel, analyze_snapshot

router = APIRouter(tags=["recommendations"])


def _parse_allowance_plan(value: object) -> object:
    # FastAPI parses the body into Python dicts. Existing strict models accept
    # ISO dates/decimal strings in JSON mode, as emitted by their own serializer.
    if isinstance(value, dict):
        return DailyAllowancePlan.model_validate_json(json.dumps(value))
    return value


class RecommendationRequest(SnapshotModel):
    model_config = ConfigDict(json_schema_extra={"example": {
        "snapshot": {
            "categories": [{"id": "dining", "name": "Dining", "emoji": "", "budget": 300,
                            "elasticity": "elastic", "recurring": False}],
            "transactions": [{"id": "demo", "description": "Sample dining spending", "amount": 240,
                              "categoryId": "dining", "date": "2026-11-12", "confidence": 1, "confirmed": True}],
            "goals": [],
        },
        "timezone": "America/Chicago", "historyComplete": True,
    }})

    snapshot: BudgetSnapshot
    timezone: str = Field(description="User's IANA timezone, e.g. America/Chicago.")
    dailyAllowancePlan: Annotated[DailyAllowancePlan | None, BeforeValidator(_parse_allowance_plan)] = None
    historyComplete: bool = Field(default=True, description="False suppresses daily advice when history is incomplete.")

    @field_validator("timezone")
    @classmethod
    def validate_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError("Use a valid IANA timezone, e.g. America/Chicago") from exc
        return value


class RecommendationResponse(SnapshotModel):
    asOf: datetime
    timezone: str
    recommendations: list[RecommendationAdvice]
    dailyAllowancePlan: DailyAllowancePlan


def get_recommendation_service(http_request: Request) -> LLMRecommendationService:
    return LLMRecommendationService(http_request.app.state.settings, ollama=http_request.app.state.recommendation_llm)


@router.post("/recommendations", response_model=RecommendationResponse,
             responses={422: {"description": "Invalid snapshot, timezone, or daily allowance plan."}},
             description="Generate current-month and daily advice on demand. Provider failures return deterministic fallback advice with HTTP 200.")
async def recommendations(
    request: RecommendationRequest,
    service: Annotated[LLMRecommendationService, Depends(get_recommendation_service)],
) -> RecommendationResponse:
    # One instant prevents monthly/daily disagreement if a request crosses midnight.
    instant = datetime.now(timezone.utc)
    try:
        monthly = analyze_snapshot(request.snapshot, timezone_name=request.timezone, as_of=instant)
        daily = analyze_daily_snapshot(
            request.snapshot, timezone_name=request.timezone, as_of=instant,
            allowance_plan=request.dailyAllowancePlan, history_complete=request.historyComplete,
        )
        candidates = generate_candidates(monthly) + generate_daily_candidates(daily)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    # Reuse the service's bounded requests without truncating qualifying categories.
    advice = []
    for start in range(0, len(candidates), MAX_CANDIDATES):
        advice.extend(await service.generate(candidates[start:start + MAX_CANDIDATES], monthly_analysis=monthly))
    return RecommendationResponse(asOf=monthly.asOf, timezone=request.timezone,
                                  recommendations=advice, dailyAllowancePlan=daily.allowancePlan)
