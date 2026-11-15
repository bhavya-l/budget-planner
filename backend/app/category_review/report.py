"""Demo report orchestration; no generated changes are applied or stored here."""
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from app.llm import GenerationError
from .snapshot import ReviewTransaction, build_monthly_snapshot
from .candidates import propose_other_categories
from .evaluation import evaluate_category_structure

router = APIRouter(tags=["category review"])


class ReportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    month: str = Field(pattern=r"^\d{4}-\d{2}$")
    timezone: str
    categoryRevision: int = Field(ge=1)
    transactions: list[ReviewTransaction] = Field(max_length=500)


@router.post("/category-review/report")
async def monthly_report(body: ReportRequest, request: Request):
    current = await run_in_threadpool(request.app.state.categories.read)
    if current.revision != body.categoryRevision:
        raise HTTPException(409, "Categories changed. Refresh and retry the review.")
    categories = await run_in_threadpool(request.app.state.categories.for_month, body.month)
    stage = "Monthly snapshot"
    try:
        active_ids = {c.id for c in categories}
        retired = [c.model_copy(update={"budget": 0.0, "name": c.name[:80] + " (retired)"})
                   for c in current.archivedCategories
                   if c.id not in active_ids and any(t.categoryId == c.id for t in body.transactions)]
        snapshot = build_monthly_snapshot(month=body.month, timezone_name=body.timezone,
                                          transactions=body.transactions, categories=categories + retired)
        analysis = build_monthly_snapshot(month=body.month, timezone_name=body.timezone,
                                          transactions=[t for t in body.transactions if t.categoryId in active_ids], categories=categories)
        stage = "Other category analysis"
        candidates = await propose_other_categories(snapshot=analysis, categories=categories, llm=request.app.state.llm)
        stage = "Category structure evaluation"
        evaluation = await evaluate_category_structure(snapshot=analysis, categories=categories,
                                                       other_candidates=candidates, llm=request.app.state.llm)
    except GenerationError as exc:
        raise HTTPException(503, f"{stage} failed: {exc}") from exc
    except (ValueError, KeyError) as exc:
        raise HTTPException(422, str(exc)) from exc
    latest = await run_in_threadpool(request.app.state.categories.read)
    if latest.revision != current.revision:
        raise HTTPException(409, "Categories changed during the review. Refresh and retry.")
    delta = sum(len(p.proposedCategories) - (0 if p.action == "add" else len(p.sourceCategoryIds))
                for p in evaluation.proposals)
    return {
        "month": body.month, "generatedAt": datetime.now(timezone.utc).isoformat(),
        "model": request.app.state.llm.model, "categoryRevision": current.revision,
        "currentCategoryCount": len(categories), "proposedCategoryCount": len(categories) + delta,
        "snapshot": snapshot, "proposals": evaluation.model_dump()["proposals"],
    }
