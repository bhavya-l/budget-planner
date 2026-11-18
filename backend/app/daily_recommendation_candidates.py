"""Deterministic daily advisory candidates; no monthly candidate rules or notifications."""

import hashlib
import json
from datetime import date
from decimal import Decimal
from typing import Literal

from app.daily_spending_analysis import DailyCategorySpending, DailySpendingAnalysis
from app.spending_analysis import SnapshotModel


class DailyRecommendationCandidate(SnapshotModel):
    id: str
    categoryId: str
    categoryName: str
    localDate: date
    timezone: str
    recommendationType: Literal["daily_allowance_approaching", "daily_allowance_exceeded"]
    priority: Literal["low", "high"]
    periodStart: date
    periodEnd: date
    spentToday: Decimal
    dailyAllowance: Decimal
    remainingDailyAllowance: Decimal
    monthlyBudget: Decimal
    monthlyRemainingBudget: Decimal
    budgetUsedForAllowance: Decimal
    openingRemainingBudget: Decimal
    daysIncludingToday: int
    message: str
    evidence: list[str]


def _money(amount: Decimal) -> str:
    return f"-${abs(amount):,.2f}" if amount < 0 else f"${amount:,.2f}"


def generate_daily_candidates(analysis: DailySpendingAnalysis) -> list[DailyRecommendationCandidate]:
    if not isinstance(analysis, DailySpendingAnalysis):
        raise TypeError("analysis must be a DailySpendingAnalysis")
    seen: dict[str, DailyCategorySpending] = {}
    result: dict[str, DailyRecommendationCandidate] = {}
    for category in analysis.categories:
        previous = seen.get(category.categoryId)
        if previous is not None:
            if previous != category:
                raise ValueError(f"Conflicting daily analysis rows for {category.categoryId!r}")
            continue
        seen[category.categoryId] = category
        target = category.target
        if target.categoryId != category.categoryId:
            raise ValueError("Daily target and spending category IDs must match")
        allowance, spent = target.dailyAllowance, category.spentToday
        if target.status not in ("ready", "budget_exhausted") or allowance is None:
            continue
        amounts = [allowance, spent, category.monthlyBudget, category.monthlyRemainingBudget,
                   target.budgetAtStartOfDay, target.openingRemainingBudget]
        if any(a is None or not a.is_finite() for a in amounts) or allowance < 0:
            raise ValueError("Daily candidate evidence must contain finite, usable amounts")
        if spent <= 0:
            continue
        if spent > allowance:
            kind, priority = "daily_allowance_exceeded", "high"
            message = "Check today's entries, then review your monthly budget before making another optional purchase."
            condition = "Today's spending is above the suggested daily amount."
        elif allowance > 0 and spent * Decimal(100) >= allowance * Decimal(80):
            kind, priority = "daily_allowance_approaching", "low"
            message = "You're close to today's suggested amount. Consider which upcoming purchases are essential and which could wait."
            condition = "Today's spending has reached at least 80% of the suggested daily amount without going over it."
        else:
            continue
        identity = json.dumps([category.categoryId, analysis.localDate.isoformat(), kind],
                              ensure_ascii=False, separators=(",", ":"))
        candidate = DailyRecommendationCandidate(
            id=f"{kind}:{hashlib.sha256(identity.encode('utf-8')).hexdigest()}",
            categoryId=category.categoryId, categoryName=category.categoryName, localDate=analysis.localDate,
            timezone=analysis.timezone, recommendationType=kind, priority=priority,
            periodStart=analysis.periodStart, periodEnd=analysis.periodEnd, spentToday=spent,
            dailyAllowance=allowance, remainingDailyAllowance=allowance - spent,
            monthlyBudget=category.monthlyBudget, monthlyRemainingBudget=category.monthlyRemainingBudget,
            budgetUsedForAllowance=target.budgetAtStartOfDay, openingRemainingBudget=target.openingRemainingBudget,
            daysIncludingToday=analysis.daysIncludingToday, message=message,
            evidence=[
                f"Spent today, after refunds: {_money(spent)}. Suggested daily amount: {_money(allowance)}.",
                f"The monthly balance at the start of today was {_money(target.openingRemainingBudget)}. "
                f"The daily guide divides the available amount over {analysis.daysIncludingToday} "
                f"{'day' if analysis.daysIncludingToday == 1 else 'days'}, including today, and rounds down to cents. "
                "If no budget is left, the guide is $0.00.",
                f"Monthly budget when today's guide was set: {_money(target.budgetAtStartOfDay)}. "
                f"Current monthly budget: {_money(category.monthlyBudget)}. "
                + (f"Currently over the monthly budget by {_money(abs(category.monthlyRemainingBudget))}."
                   if category.monthlyRemainingBudget < 0 else f"Left this month: {_money(category.monthlyRemainingBudget)}."),
                condition,
                f"Local date: {analysis.localDate.isoformat()} ({analysis.timezone}); "
                f"monthly period: {analysis.periodStart.isoformat()} through {analysis.periodEnd.isoformat()}.",
            ],
        )
        result[candidate.id] = candidate
    return sorted(result.values(), key=lambda c: (0 if c.priority == "high" else 1, c.categoryId))
