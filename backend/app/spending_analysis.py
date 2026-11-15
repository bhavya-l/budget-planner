"""Deterministic analysis of a frontend-shaped budget snapshot. No I/O or mutations."""

import calendar
import math
import re
from datetime import date, datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, StringConstraints, field_validator, model_validator

from app.category import Category

CENT = Decimal("0.01")
MAX_AMOUNT = Decimal("1000000000000")


def _money(value: object) -> Decimal:
    # Reject coercion of strings/bools and bound amounts before Decimal arithmetic.
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise ValueError("Money must be a finite number, not a string or boolean")
    if isinstance(value, float) and not math.isfinite(value):
        raise ValueError("Money must be finite")
    amount = Decimal(str(value))
    if not amount.is_finite() or abs(amount) > MAX_AMOUNT:
        raise ValueError("Money must be finite and within the supported range")
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def _nonnegative_money(value: object) -> Decimal:
    amount = _money(value)
    if Decimal(str(value)) < 0:
        raise ValueError("Budgets and goal amounts must not be negative")
    return amount


Money = Annotated[Decimal, BeforeValidator(_money)]
NonnegativeMoney = Annotated[Decimal, Field(ge=0), BeforeValidator(_nonnegative_money)]
Identifier = Annotated[str, StringConstraints(min_length=1, max_length=200)]


def _nonblank(value: str) -> str:
    if not value.strip():
        raise ValueError("IDs and names must not be blank")
    # IDs are matched exactly; do not silently trim them into different identities.
    return value


def _parse_transaction_date(value: str) -> date | datetime:
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        return date.fromisoformat(value)
    if "T" not in value:
        raise ValueError("Use YYYY-MM-DD or an ISO timestamp with a timezone")
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise ValueError("Transaction timestamps must include a timezone")
    return parsed


class AnalysisCategory(Category):
    """Same Category fields; absent/null budgets explicitly mean unknown."""

    budget: NonnegativeMoney | None = None

    @field_validator("id", "name", mode="before")
    @classmethod
    def validate_identity(cls, value: object) -> object:
        if isinstance(value, str):
            _nonblank(value)
            if value != value.strip():
                raise ValueError("Category IDs and names must not have surrounding whitespace")
        return value


class SnapshotModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class AnalysisTransaction(SnapshotModel):
    id: Identifier
    description: str
    amount: Money  # Negative transactions are refunds/credits and reduce net spending.
    categoryId: Identifier
    date: str
    confidence: float = Field(ge=0, le=1, allow_inf_nan=False)
    confirmed: bool

    @field_validator("id", "categoryId")
    @classmethod
    def validate_identity(cls, value: str) -> str:
        return _nonblank(value)

    @field_validator("date")
    @classmethod
    def validate_date(cls, value: str) -> str:
        _parse_transaction_date(value)
        return value


class AnalysisGoal(SnapshotModel):
    id: Identifier
    name: Annotated[str, StringConstraints(min_length=1)]
    target: NonnegativeMoney
    saved: NonnegativeMoney
    monthlyContribution: NonnegativeMoney

    @field_validator("id", "name")
    @classmethod
    def validate_identity(cls, value: str) -> str:
        return _nonblank(value)


class BudgetSnapshot(SnapshotModel):
    """Select categories/transactions/goals from AppState; budgets live on categories."""

    categories: list[AnalysisCategory]
    transactions: list[AnalysisTransaction]
    goals: list[AnalysisGoal] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_references(self):
        for field in ("categories", "transactions", "goals"):
            items = getattr(self, field)
            if len({item.id for item in items}) != len(items):
                raise ValueError(f"Duplicate {field} IDs")
        category_ids = {category.id for category in self.categories}
        for transaction in self.transactions:
            if transaction.categoryId not in category_ids:
                raise ValueError(f"Transaction {transaction.id!r} references unknown category {transaction.categoryId!r}")
        return self


class CategorySpending(SnapshotModel):
    categoryId: str
    name: str
    budget: Decimal | None
    spent: Decimal
    budgetUtilizationPercent: Decimal | None
    remainingBudget: Decimal | None
    transactionCount: int


class SpendingAnalysis(SnapshotModel):
    periodStart: date
    periodEnd: date  # Inclusive last calendar day of the month.
    asOf: datetime
    timezone: str
    daysRemaining: int  # Calendar days after today; matches frontend daysLeftInMonth.
    categories: list[CategorySpending]
    goals: list[AnalysisGoal]  # Validated snapshot only; no goal allocation or recommendations.


def analyze_snapshot(
    snapshot: BudgetSnapshot | dict,
    *,
    timezone_name: str,
    as_of: datetime | None = None,
) -> SpendingAnalysis:
    """Analyze the month containing as_of in the user's explicit IANA timezone.

    Date-only transactions are local calendar days. Timestamps are converted to
    the user's timezone. Future transactions, even later today, are not counted.
    JSON output uses decimal strings to preserve money/percentage precision.
    """
    validated = BudgetSnapshot.model_validate(snapshot)
    try:
        local_timezone = ZoneInfo(timezone_name)
    except (ZoneInfoNotFoundError, ValueError, TypeError) as exc:
        raise ValueError("timezone_name must be a valid IANA timezone, e.g. America/Chicago") from exc
    instant = as_of if as_of is not None else datetime.now(timezone.utc)
    if not isinstance(instant, datetime) or instant.tzinfo is None or instant.utcoffset() is None:
        raise ValueError("as_of must be a timezone-aware datetime")
    local_now = instant.astimezone(local_timezone)
    today = local_now.date()
    start = today.replace(day=1)
    end = today.replace(day=calendar.monthrange(today.year, today.month)[1])
    totals = {category.id: Decimal("0.00") for category in validated.categories}
    counts = dict.fromkeys(totals, 0)
    for transaction in validated.transactions:
        occurred = _parse_transaction_date(transaction.date)
        if isinstance(occurred, datetime):
            local_date = occurred.astimezone(local_timezone).date()
            if occurred > instant:
                continue
        else:
            local_date = occurred
        if start <= local_date <= today:
            totals[transaction.categoryId] += transaction.amount
            counts[transaction.categoryId] += 1

    categories = []
    for category in validated.categories:
        spent = totals[category.id]
        budget = category.budget
        utilization = (spent / budget * 100).quantize(CENT, rounding=ROUND_HALF_UP) if budget else None
        categories.append(CategorySpending(
            categoryId=category.id, name=category.name, budget=budget, spent=spent,
            budgetUtilizationPercent=utilization,
            remainingBudget=budget - spent if budget is not None else None,
            transactionCount=counts[category.id],
        ))
    return SpendingAnalysis(
        periodStart=start, periodEnd=end, asOf=local_now, timezone=timezone_name,
        daysRemaining=(end - today).days, categories=categories, goals=validated.goals,
    )
