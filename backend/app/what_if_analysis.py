"""Read-only recorded-spending analysis. No database, providers, or plan generation."""

from datetime import datetime
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic import Field

from app.spending_analysis import SnapshotModel
from app.what_if_models import (
    MAX_CENTS, Cents, Exclusion, InputContext, InputSources, InputTransaction, Original,
    PlanAllocation, Preferences, ScenarioPreference, SignedCents, TextId, VersionOne, WhatIfAnalysisRequest,
    parse_timestamp,
)

class WhatIfValidationRoute(APIRoute):
    """Keep invalid numeric inputs (e.g. 1e309) out of JSON error responses.

    FastAPI's default error echoes inputs; nonfinite floats cannot be JSON encoded.
    Scope this handler to What-if rather than changing other APIs' behavior.
    """

    def get_route_handler(self):
        handler = super().get_route_handler()

        async def validated(request):
            try:
                return await handler(request)
            except RequestValidationError as exc:
                errors = [{key: error[key] for key in ("loc", "msg", "type")} for error in exc.errors()]
                return JSONResponse(status_code=422, content={"detail": errors})

        return validated


router = APIRouter(tags=["what-if"], route_class=WhatIfValidationRoute)


class AnalysisWindow(SnapshotModel):
    id: str  # Local YYYY-MM.
    kind: Literal["preceding-calendar-month", "current-partial-month"]
    startAt: str
    endAt: str
    endInclusive: bool
    historyCompleteness: Literal["unknown"] = "unknown"


class MonthlyRecordedSpending(SnapshotModel):
    windowId: str
    recordAvailability: Literal["observed", "no-eligible-records"]
    observedTransactionCount: int = Field(ge=0)
    purchaseCount: int = Field(ge=0)  # Positive amounts only; refunds/zero entries excluded.
    refundCount: int = Field(ge=0)
    netSpendingCents: SignedCents | None
    positivePurchaseTotalCents: Cents | None
    refundTotalCents: Cents | None  # Positive magnitude; subtracted in net spending.
    averagePositivePurchaseCents: Cents | None  # Rounded half up to a whole cent.


class ObservedDifference(SnapshotModel):
    fromWindowId: str
    toWindowId: str
    netChangeCents: SignedCents
    description: str


class CategoryAnalysis(SnapshotModel):
    category: PlanAllocation
    categoryStatus: Literal["active", "archived"]
    months: list[MonthlyRecordedSpending]
    observedMonthDifferences: list[ObservedDifference]


class AnalyzedTransaction(InputTransaction):
    windowId: str | None
    outsideAnalysisWindow: bool
    includedInAnalysis: bool


class TransactionExclusion(SnapshotModel):
    transactionId: TextId
    reasons: list[Literal["unconfirmed", "unknown-category", "future-dated", "outside-analysis-window"]]


class ValidatedPlanningInputs(SnapshotModel):
    incomeCents: Cents | None
    savingsTargetCents: Cents | None
    currentAllocations: list[PlanAllocation]
    archivedCategories: list[PlanAllocation]
    archiveAvailability: Literal["recorded", "not-recorded"]
    setupPreferences: Preferences
    originalSetup: Original
    scenarioPreferences: list[ScenarioPreference] = Field(default_factory=list)
    preferenceMeaning: Literal["soft-priorities-not-ranked-or-mandatory"] = "soft-priorities-not-ranked-or-mandatory"


class WhatIfAnalysisResponse(SnapshotModel):
    contractVersion: VersionOne = 1
    context: InputContext
    sources: InputSources
    planningInputs: ValidatedPlanningInputs
    historyCompleteness: Literal["unknown"] = "unknown"
    windows: list[AnalysisWindow]
    categories: list[CategoryAnalysis]
    overall: list[MonthlyRecordedSpending]  # Includes active AND archived categories.
    overallObservedMonthDifferences: list[ObservedDifference]
    transactions: list[AnalyzedTransaction]  # All submitted history, normalized, never reassigned.
    exclusions: list[TransactionExclusion]
    outsideAnalysisWindowIds: list[str]
    limitations: list[str]


def _safe(value: int) -> int:
    if abs(value) > MAX_CENTS:
        raise ValueError("Recorded-spending aggregate exceeds the safe integer cent range")
    return value


def _windows(instant: datetime, zone: ZoneInfo) -> list[AnalysisWindow]:
    local = instant.astimezone(zone)
    month_index = (local.year - 1) * 12 + local.month - 1
    windows = []
    for offset in (-3, -2, -1, 0):
        index = month_index + offset
        if index < 0:  # Up to three preceding months, even near Python's date lower bound.
            continue
        year, month = divmod(index, 12)
        start = datetime(year + 1, month + 1, 1, tzinfo=zone)
        if offset == 0:
            end = local
        else:
            next_year, next_month = divmod(index + 1, 12)
            end = datetime(next_year + 1, next_month + 1, 1, tzinfo=zone)
        windows.append(AnalysisWindow(id=f"{start.year:04d}-{start.month:02d}",
            kind="current-partial-month" if offset == 0 else "preceding-calendar-month",
            startAt=start.isoformat(), endAt=end.isoformat(), endInclusive=offset == 0))
    return windows


def _summarize(window: AnalysisWindow, entries: list[AnalyzedTransaction]) -> MonthlyRecordedSpending:
    purchases = [t.amountCents for t in entries if t.amountCents > 0]
    refunds = [-t.amountCents for t in entries if t.amountCents < 0]
    positive_total = _safe(sum(purchases))
    refund_total = _safe(sum(refunds))
    net = _safe(positive_total - refund_total)
    # Integer arithmetic avoids floating-point loss. Average is nearest whole cent, half up.
    average = (2 * positive_total + len(purchases)) // (2 * len(purchases)) if purchases else None
    return MonthlyRecordedSpending(windowId=window.id,
        recordAvailability="observed" if entries else "no-eligible-records",
        observedTransactionCount=len(entries), purchaseCount=len(purchases), refundCount=len(refunds),
        netSpendingCents=net if entries else None,
        positivePurchaseTotalCents=positive_total if entries else None,
        refundTotalCents=refund_total if entries else None,
        averagePositivePurchaseCents=average)


def _differences(months: list[MonthlyRecordedSpending], windows: list[AnalysisWindow]) -> list[ObservedDifference]:
    result = []
    # Do not compare an incomplete current month to a full calendar month.
    complete = [m for m, w in zip(months, windows) if w.kind == "preceding-calendar-month"]
    for previous, current in zip(complete, complete[1:]):
        if previous.netSpendingCents is None or current.netSpendingCents is None:
            continue
        change = _safe(current.netSpendingCents - previous.netSpendingCents)
        result.append(ObservedDifference(fromWindowId=previous.windowId, toWindowId=current.windowId,
            netChangeCents=change,
            description="Difference in recorded net spending between adjacent calendar months; coverage is unknown."))
    return result


def analyze_what_if(request: WhatIfAnalysisRequest) -> WhatIfAnalysisResponse:
    """Deterministic function of a validated snapshot; it neither mutates nor persists it."""
    instant = parse_timestamp(request.context.capturedAt)
    zone = ZoneInfo(request.context.timezone)
    windows = _windows(instant, zone)
    active = {c.categoryId for c in request.currentAllocations}
    archived = {c.categoryId for c in request.archivedCategories}

    def category_status(category_id: str):
        return "active" if category_id in active else "archived" if category_id in archived else "unknown"

    transactions = []
    exclusions = []
    outside_ids = []
    grouped: dict[tuple[str, str], list[AnalyzedTransaction]] = {}
    window_entries: dict[str, list[AnalyzedTransaction]] = {w.id: [] for w in windows}
    for entry in request.history.transactions:
        occurred = parse_timestamp(entry.date)
        local = occurred.astimezone(zone)
        status = category_status(entry.categoryId)
        reasons: list[Exclusion] = []
        if not entry.confirmed:
            reasons.append("unconfirmed")
        if status == "unknown":
            reasons.append("unknown-category")
        if occurred > instant:
            reasons.append("future-dated")
        month_id = f"{local.year:04d}-{local.month:02d}"
        # Month membership plus the instant check handles both boundaries and DST folds.
        window_id = month_id if month_id in window_entries and occurred <= instant else None
        if window_id is None:
            outside_ids.append(entry.id)
        included = not reasons and window_id is not None
        normalized = AnalyzedTransaction(**{**entry.model_dump(), "categoryStatus": status,
            "analysisEligibility": "excluded" if reasons else "eligible", "exclusionReasons": reasons},
            windowId=window_id, outsideAnalysisWindow=window_id is None, includedInAnalysis=included)
        transactions.append(normalized)
        all_reasons = [*reasons, *(["outside-analysis-window"] if window_id is None else [])]
        if all_reasons:
            exclusions.append(TransactionExclusion(transactionId=entry.id, reasons=all_reasons))
        if included:
            grouped.setdefault((entry.categoryId, window_id), []).append(normalized)
            window_entries[window_id].append(normalized)

    categories = []
    for category in request.currentAllocations + request.archivedCategories:
        months = [_summarize(w, grouped.get((category.categoryId, w.id), [])) for w in windows]
        categories.append(CategoryAnalysis(category=category.model_copy(deep=True),
            categoryStatus=category_status(category.categoryId), months=months,
            observedMonthDifferences=_differences(months, windows)))
    overall = [_summarize(w, window_entries[w.id]) for w in windows]
    preferences = request.setupPreferences.model_copy(deep=True)
    for entry in preferences.entries:
        entry.categoryStatus = category_status(entry.categoryId)
    # Model validation already checked semantics/amounts. Never rank or execute preferences.
    planning = ValidatedPlanningInputs(incomeCents=request.incomeCents, savingsTargetCents=request.savingsTargetCents,
        currentAllocations=[c.model_copy(deep=True) for c in request.currentAllocations],
        archivedCategories=[c.model_copy(deep=True) for c in request.archivedCategories],
        archiveAvailability=request.archiveAvailability, setupPreferences=preferences,
        originalSetup=request.originalSetup.model_copy(deep=True),
        scenarioPreferences=[p.model_copy(deep=True) for p in request.scenarioPreferences])
    limitations = [
        "Recorded history has unknown completeness; no records does not establish zero spending.",
        "Totals cover eligible recorded entries only, including archived categories and refunds.",
        "Adjacent-month differences describe recorded totals, not verified changes in habits.",
        "The current partial month is not compared with preceding full calendar months.",
        "Category names, budgets and revision are the supplied snapshot, not verified against the live shared database.",
        "Current budgets already include setup reductions; preference contributions are not subtracted again.",
    ]
    if request.incomeCents is None:
        limitations.append("Current income is missing.")
    if request.savingsTargetCents is None:
        limitations.append("The monthly savings target is missing; it is not treated as zero.")
    if not request.context.setupConfirmed:
        limitations.append("Setup is not confirmed; local default values may still be present.")
    if preferences.status != "available":
        limitations.append(f"Setup preferences are {preferences.status}; no reduction priorities are inferred.")
    if request.originalSetup.status != "captured":
        limitations.append("The original setup snapshot is unavailable or pending.")
    if request.archiveAvailability == "not-recorded":
        limitations.append("An archived category list was not recorded; unresolved references remain unknown.")
    return WhatIfAnalysisResponse(context=request.context.model_copy(deep=True), sources=request.sources.model_copy(deep=True),
        planningInputs=planning, windows=windows, categories=categories, overall=overall,
        overallObservedMonthDifferences=_differences(overall, windows), transactions=transactions,
        exclusions=exclusions, outsideAnalysisWindowIds=outside_ids, limitations=limitations)


@router.post("/what-if/analysis", response_model=WhatIfAnalysisResponse)
def what_if_analysis(body: WhatIfAnalysisRequest) -> WhatIfAnalysisResponse:
    """Analyze a version-1 frontend input snapshot without saving or generating plans."""
    try:
        return analyze_what_if(body)
    except (ValueError, OverflowError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
