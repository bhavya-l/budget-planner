"""Build a completed month's spending snapshot from explicitly supplied purchases."""

from datetime import datetime, timezone
from decimal import Decimal
from typing import Annotated
from zoneinfo import ZoneInfo

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints

from app.category import Category, CategorySnapshot

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class ReviewTransaction(BaseModel):
    """Matches the saved frontend Transaction fields for all purchase entries."""

    model_config = ConfigDict(extra="forbid")

    id: Text
    description: Text
    amount: Decimal = Field(gt=0, decimal_places=2, allow_inf_nan=False)
    categoryId: Text
    date: AwareDatetime
    confirmed: bool = Field(strict=True)
    confidence: float = Field(ge=0, le=1, allow_inf_nan=False)


def _cents(amount: Decimal | float) -> int:
    value = Decimal(str(amount)) * 100
    if not value.is_finite() or value != value.to_integral_value():
        raise ValueError("Amounts and budgets must have at most two decimal places.")
    return int(value)


def build_monthly_snapshot(
    *,
    month: str,
    transactions: list[dict | ReviewTransaction],
    categories: list[dict | Category],
    timezone_name: str = "America/Chicago",
    as_of: datetime | None = None,
) -> dict:
    """Return JSON-ready USD summaries; inputs are never changed or persisted.

    `month` is YYYY-MM and must be completed in `timezone_name`. Category budgets
    are the supplied CURRENT plan, not historical allocations. Demo and manual
    purchases use the same fields and are processed identically.
    """
    if len(month) != 7 or month[4] != "-" or not (month[:4] + month[5:]).isdigit():
        raise ValueError("month must use YYYY-MM format.")
    zone = ZoneInfo(timezone_name)
    year, number = map(int, month.split("-"))
    start = datetime(year, number, 1, tzinfo=zone)
    end = datetime(year + (number == 12), 1 if number == 12 else number + 1, 1, tzinfo=zone)
    now = as_of if as_of is not None else datetime.now(timezone.utc)
    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError("as_of must include a timezone.")
    if end > now:
        raise ValueError("Select a completed month; current and future months are not monthly reports yet.")

    # Reuse the authoritative category contract, including unique ID/name checks.
    category_list = CategorySnapshot(revision=1, categories=categories).categories
    records = [ReviewTransaction.model_validate(item) for item in transactions]
    if len({item.id for item in records}) != len(records):
        raise ValueError("Transaction IDs must be unique; duplicate inputs would double-count spending.")
    known_ids = {category.id for category in category_list}
    excluded = {"unconfirmed": 0, "outsideMonth": 0}
    included: list[ReviewTransaction] = []
    for item in records:
        # Each excluded entry receives one reason, in this priority order.
        if not item.confirmed:
            excluded["unconfirmed"] += 1
        elif not start <= item.date < end:
            excluded["outsideMonth"] += 1
        else:
            if item.categoryId not in known_ids:
                raise ValueError(f"Transaction {item.id!r} references unknown category {item.categoryId!r}.")
            included.append(item)
    included.sort(key=lambda item: (item.date, item.id))

    summaries = []
    for category in category_list:
        purchases = [item for item in included if item.categoryId == category.id]
        budget = _cents(category.budget)
        spent = sum(_cents(item.amount) for item in purchases)
        groups: dict[str, dict] = {}
        for item in purchases:
            # Group formatting differences only. No merchant or semantic inference.
            normalized = " ".join(item.description.split()).casefold()
            group = groups.setdefault(normalized, {
                "description": " ".join(item.description.split()),
                "count": 0, "spentCents": 0, "transactionIds": [],
            })
            group["count"] += 1
            group["spentCents"] += _cents(item.amount)
            group["transactionIds"].append(item.id)
        summaries.append({
            "categoryId": category.id,
            "name": category.name,
            "elasticity": category.elasticity,
            "recurring": category.recurring,
            "purchaseCount": len(purchases),
            "activeDays": len({item.date.astimezone(zone).date() for item in purchases}),
            "spentCents": spent,
            "budgetCents": budget,
            "differenceFromBudgetCents": spent - budget,
            "budgetUsedPercent": float(round(Decimal(spent) * 100 / budget, 2)) if budget else None,
            "budgetStatus": (
                "no_budget" if not budget else
                "over" if spent > budget else
                "under" if spent < budget else "at_budget"
            ),
            "transactionIds": [item.id for item in purchases],
            "descriptionGroups": sorted(groups.values(), key=lambda group: (-group["spentCents"], group["description"].casefold())),
        })

    return {
        "schemaVersion": 1,
        "month": month,
        "timezone": timezone_name,
        "periodStart": start.isoformat(),
        "periodEndExclusive": end.isoformat(),
        "currency": "USD",
        "budgetBasis": "current_plan_not_historical",
        "inputCount": len(records),
        "includedCount": len(included),
        "excludedCounts": excluded,
        "hasData": bool(included),
        "totalSpentCents": sum(row["spentCents"] for row in summaries),
        "totalBudgetCents": sum(row["budgetCents"] for row in summaries),
        "categories": summaries,
        # Retain evidence for later stages without looking entries up in frontend storage.
        "purchases": [{
            "id": item.id, "description": item.description,
            "amountCents": _cents(item.amount), "categoryId": item.categoryId,
            "date": item.date.isoformat(),
        } for item in included],
    }
