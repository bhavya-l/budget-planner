"""Timezone-aware daily spending and advisory allowances, separate from monthly rules."""

from datetime import date, datetime, timezone
from decimal import Decimal, ROUND_DOWN
from typing import Literal

from pydantic import Field, model_validator

from app.spending_analysis import (
    CENT, BudgetSnapshot, SnapshotModel, _parse_transaction_date, analyze_snapshot,
)

TargetStatus = Literal["ready", "budget_exhausted", "missing_budget", "zero_budget", "fixed_expense",
                       "incomplete_history", "missing_target"]


class DailyAllowanceTarget(SnapshotModel):
    categoryId: str
    budgetAtStartOfDay: Decimal | None = Field(ge=0, allow_inf_nan=False)
    spentBeforeToday: Decimal = Field(allow_inf_nan=False)
    openingRemainingBudget: Decimal | None = Field(allow_inf_nan=False)
    dailyAllowance: Decimal | None = Field(ge=0, allow_inf_nan=False)
    status: TargetStatus


class DailyAllowancePlan(SnapshotModel):
    """Retain/serialize this per user/day to freeze targets after edits as well as purchases."""

    localDate: date
    timezone: str
    periodStart: date
    periodEnd: date
    daysIncludingToday: int = Field(ge=1)
    targets: list[DailyAllowanceTarget]

    @model_validator(mode="after")
    def validate_plan(self):
        if not self.periodStart <= self.localDate <= self.periodEnd:
            raise ValueError("Allowance date must be within its budget period")
        if self.daysIncludingToday != (self.periodEnd - self.localDate).days + 1:
            raise ValueError("Allowance plan has an inconsistent calendar-day count")
        if len({t.categoryId for t in self.targets}) != len(self.targets):
            raise ValueError("Duplicate daily allowance category IDs")
        for target in self.targets:
            if target.status in ("ready", "budget_exhausted"):
                if target.budgetAtStartOfDay is None or target.budgetAtStartOfDay <= 0 or target.openingRemainingBudget is None:
                    raise ValueError("An active daily target requires a positive monthly budget and opening balance")
                if target.openingRemainingBudget != target.budgetAtStartOfDay - target.spentBeforeToday:
                    raise ValueError("Daily target has inconsistent opening amounts")
                expected = (max(Decimal("0.00"), target.openingRemainingBudget) / self.daysIncludingToday).quantize(CENT, rounding=ROUND_DOWN)
                if target.dailyAllowance != expected:
                    raise ValueError("Daily target allowance does not match its opening balance")
        return self


class DailyCategorySpending(SnapshotModel):
    categoryId: str
    categoryName: str
    spentToday: Decimal
    transactionCountToday: int
    monthlyBudget: Decimal | None
    monthlySpent: Decimal
    monthlyRemainingBudget: Decimal | None
    target: DailyAllowanceTarget


class DailySpendingAnalysis(SnapshotModel):
    localDate: date
    timezone: str
    asOf: datetime
    periodStart: date
    periodEnd: date
    daysIncludingToday: int
    allowancePlan: DailyAllowancePlan
    categories: list[DailyCategorySpending]


def analyze_daily_snapshot(
    snapshot: BudgetSnapshot | dict,
    *,
    timezone_name: str,
    as_of: datetime | None = None,
    allowance_plan: DailyAllowancePlan | None = None,
    history_complete: bool = True,
) -> DailySpendingAnalysis:
    """Today's net spending against a stable, whole-cent, opening-of-day allowance.

    Reuses Step 1 validation, monthly totals, date parsing and user timezone. With
    no saved plan, reconstruct opening balances by excluding today's entries.
    Pass the returned plan on subsequent calls to freeze same-day budget/history
    edits too. No global cache, disk storage, account state or budget mutation.
    """
    if not isinstance(history_complete, bool):
        raise ValueError("history_complete must be a boolean")
    validated = BudgetSnapshot.model_validate(snapshot)
    instant = as_of if as_of is not None else datetime.now(timezone.utc)
    monthly = analyze_snapshot(validated, timezone_name=timezone_name, as_of=instant)
    today = monthly.asOf.date()
    days = monthly.daysRemaining + 1
    totals = {c.id: Decimal("0.00") for c in validated.categories}
    counts = dict.fromkeys(totals, 0)
    for transaction in validated.transactions:
        occurred = _parse_transaction_date(transaction.date)
        if isinstance(occurred, datetime):
            if occurred > instant:
                continue
            local_date = occurred.astimezone(monthly.asOf.tzinfo).date()
        else:
            local_date = occurred
        if local_date == today:
            totals[transaction.categoryId] += transaction.amount
            counts[transaction.categoryId] += 1

    by_id = {c.id: c for c in validated.categories}
    if allowance_plan is not None:
        if not isinstance(allowance_plan, DailyAllowancePlan):
            raise TypeError("allowance_plan must be a DailyAllowancePlan")
        if (allowance_plan.localDate != today or allowance_plan.timezone != timezone_name or
                allowance_plan.periodStart != monthly.periodStart or allowance_plan.periodEnd != monthly.periodEnd or
                allowance_plan.daysIncludingToday != days):
            raise ValueError("Allowance plan belongs to a different local date, timezone or budget period")
        plan = allowance_plan.model_copy(deep=True)
    else:
        targets = []
        for category in monthly.categories:
            before_today = category.spent - totals[category.categoryId]
            opening = category.budget - before_today if category.budget is not None else None
            if not history_complete:
                status = "incomplete_history"
            elif by_id[category.categoryId].elasticity != "elastic":
                status = "fixed_expense"
            elif category.budget is None:
                status = "missing_budget"
            elif category.budget == 0:
                status = "zero_budget"
            elif opening <= 0:
                status = "budget_exhausted"
            else:
                status = "ready"
            allowance = (max(Decimal("0.00"), opening) / days).quantize(CENT, rounding=ROUND_DOWN) \
                if status in ("ready", "budget_exhausted") else None
            targets.append(DailyAllowanceTarget(
                categoryId=category.categoryId, budgetAtStartOfDay=category.budget,
                spentBeforeToday=before_today, openingRemainingBudget=opening,
                dailyAllowance=allowance, status=status,
            ))
        plan = DailyAllowancePlan(localDate=today, timezone=timezone_name, periodStart=monthly.periodStart,
                                  periodEnd=monthly.periodEnd, daysIncludingToday=days,
                                  targets=sorted(targets, key=lambda t: t.categoryId))

    targets_by_id = {t.categoryId: t for t in plan.targets}
    categories = []
    for category in monthly.categories:
        target = targets_by_id.get(category.categoryId)
        # Suppress unsupported targets; never silently add a category to a frozen plan.
        status = ("incomplete_history" if not history_complete else
                  "fixed_expense" if by_id[category.categoryId].elasticity != "elastic" else
                  "missing_budget" if category.budget is None else
                  "zero_budget" if category.budget == 0 else
                  "missing_target" if target is None else None)
        if status is not None:
            target = DailyAllowanceTarget(categoryId=category.categoryId,
                budgetAtStartOfDay=target.budgetAtStartOfDay if target else None,
                spentBeforeToday=target.spentBeforeToday if target else Decimal("0.00"),
                openingRemainingBudget=target.openingRemainingBudget if target else None,
                dailyAllowance=None, status=status)
        categories.append(DailyCategorySpending(
            categoryId=category.categoryId, categoryName=category.name, spentToday=totals[category.categoryId],
            transactionCountToday=counts[category.categoryId], monthlyBudget=category.budget,
            monthlySpent=category.spent, monthlyRemainingBudget=category.remainingBudget, target=target,
        ))
    return DailySpendingAnalysis(localDate=today, timezone=timezone_name, asOf=monthly.asOf,
        periodStart=monthly.periodStart, periodEnd=monthly.periodEnd, daysIncludingToday=days,
        allowancePlan=plan, categories=sorted(categories, key=lambda c: c.categoryId))
