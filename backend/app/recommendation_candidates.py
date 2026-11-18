"""Deterministic budget situations from existing analysis; no I/O or budget changes."""

import hashlib
import json
from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.spending_analysis import CategorySpending, SpendingAnalysis

RecommendationType = Literal["approaching_budget", "budget_reached", "budget_exceeded"]
Priority = Literal["low", "medium", "high"]

PRIORITIES: dict[RecommendationType, Priority] = {
    "approaching_budget": "low",
    "budget_reached": "medium",
    "budget_exceeded": "high",
}
MESSAGES: dict[RecommendationType, str] = {
    "approaching_budget": "Review upcoming {name} costs and leave room for essentials before planning optional purchases.",
    "budget_reached": "Check any {name} costs still to come this month. Use What-if to explore your options before changing your budget.",
    "budget_exceeded": "Check recent {name} entries for mistakes or refunds, then review upcoming costs and your monthly plan.",
}
CONDITIONS: dict[RecommendationType, str] = {
    "approaching_budget": "Spending is at least 80% and below 100% of the category budget.",
    "budget_reached": "Spending equals the category budget exactly.",
    "budget_exceeded": "Spending is greater than the category budget.",
}


class RecommendationCandidate(BaseModel):
    """Analysis-only record, intentionally separate from the frontend Recommendation."""

    model_config = ConfigDict(extra="forbid", strict=True)

    id: str
    categoryId: str
    categoryName: str
    recommendationType: RecommendationType
    priority: Priority
    periodStart: date
    periodEnd: date
    spent: Decimal = Field(ge=0, allow_inf_nan=False)
    budget: Decimal = Field(gt=0, allow_inf_nan=False)
    remainingBudget: Decimal = Field(allow_inf_nan=False)
    message: str
    evidence: list[str]


def _condition(category: CategorySpending) -> RecommendationType | None:
    for amount in (category.spent, category.budget, category.remainingBudget):
        if amount is not None and not amount.is_finite():
            raise ValueError("Analysis amounts must be finite")
    budget, spent = category.budget, category.spent
    if budget is None or budget <= 0 or spent < 0:
        return None
    if spent > budget:
        return "budget_exceeded"
    if spent == budget:
        return "budget_reached"
    # No division or rounded utilization percentage participates in detection.
    if spent * Decimal(100) >= budget * Decimal(80):
        return "approaching_budget"
    return None


def _candidate_id(category_id: str, analysis: SpendingAnalysis, kind: RecommendationType) -> str:
    # JSON encoding avoids ambiguity when category IDs contain delimiters.
    identity = json.dumps([category_id, analysis.periodStart.isoformat(), analysis.periodEnd.isoformat(), kind],
                          ensure_ascii=False, separators=(",", ":"))
    return f"{kind}:{hashlib.sha256(identity.encode('utf-8')).hexdigest()}"


def _money(amount: Decimal) -> str:
    return f"-${abs(amount):,.2f}" if amount < 0 else f"${amount:,.2f}"


def generate_candidates(analysis: SpendingAnalysis) -> list[RecommendationCandidate]:
    """Return one candidate per qualifying category, highest priority first.

    Consumes Step 1 output directly. Identical duplicate category rows collapse;
    conflicting rows with the same category ID are rejected instead of guessed.
    Neither the input nor any persistent state is modified.
    """
    if not isinstance(analysis, SpendingAnalysis):
        raise TypeError("analysis must be a SpendingAnalysis returned by analyze_snapshot()")
    seen_categories: dict[str, CategorySpending] = {}
    candidates: dict[str, RecommendationCandidate] = {}
    for category in analysis.categories:
        previous = seen_categories.get(category.categoryId)
        if previous is not None:
            if previous != category:
                raise ValueError(f"Conflicting analysis rows for category {category.categoryId!r}")
            continue
        seen_categories[category.categoryId] = category
        kind = _condition(category)
        if kind is None:
            continue
        if category.remainingBudget is None:
            raise ValueError(f"Analysis is missing the remaining budget for category {category.categoryId!r}")
        candidate = RecommendationCandidate(
            id=_candidate_id(category.categoryId, analysis, kind),
            categoryId=category.categoryId, categoryName=category.name,
            recommendationType=kind, priority=PRIORITIES[kind],
            periodStart=analysis.periodStart, periodEnd=analysis.periodEnd,
            spent=category.spent, budget=category.budget, remainingBudget=category.remainingBudget,
            message=MESSAGES[kind].format(name=category.name),
            evidence=[
                f"Spent this month: {_money(category.spent)}. Monthly budget: {_money(category.budget)}.",
                (f"Over the monthly budget by {_money(abs(category.remainingBudget))}." if category.remainingBudget < 0
                 else f"Left in the monthly budget: {_money(category.remainingBudget)}."),
                CONDITIONS[kind],
                f"Budget period: {analysis.periodStart.isoformat()} through {analysis.periodEnd.isoformat()} "
                f"({analysis.timezone}); analyzed as of {analysis.asOf.isoformat()}.",
            ],
        )
        candidates[candidate.id] = candidate
    rank = {"high": 0, "medium": 1, "low": 2}
    return sorted(candidates.values(), key=lambda c: (rank[c.priority], c.categoryId))
