"""Deterministic full-month allocation scenarios, not forecasts or spending promises."""

from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import ConfigDict, Field, model_validator

from app.spending_analysis import SnapshotModel
from app.what_if_analysis import (
    MonthlyRecordedSpending, WhatIfAnalysisResponse, WhatIfValidationRoute, analyze_what_if,
)
from app.what_if_models import (
    MAX_CENTS, Cents, PlanAllocation, SignedCents, VersionOne, WhatIfAnalysisRequest,
    validate_scenario_preferences,
)
from app.what_if_narrative import WhatIfNarrative, explain_plans

router = APIRouter(tags=["what-if"], route_class=WhatIfValidationRoute)


class PlanPolicy(SnapshotModel):
    """Server policy, configurable via WHAT_IF_POLICY JSON or the pure service argument.

    Basis points: 1000 = 10%. Bounds describe scenario assumptions, not affordability.
    The budget cap is always below 100%, so generation never zeros a funded category.
    """

    model_config = ConfigDict(frozen=True)
    maxReductionBps: int = Field(default=1000, ge=0, lt=10000)
    limitedHistoryReductionBps: int = Field(default=500, ge=0, lt=10000)
    smallStepReductionBps: int = Field(default=500, ge=0, lt=10000)
    historicalFloorBps: int = Field(default=9000, ge=0, le=10000)
    smallStepObjectiveBps: int = Field(default=5000, gt=0, le=10000)
    minimumHistoricalMonths: int = Field(default=2, ge=1, le=3)
    minimumPositivePurchases: int = Field(default=3, ge=1)
    smallStepMaxDonors: int = Field(default=1, ge=1)
    allowNeutralFunding: bool = True
    surplusFunding: Literal["before-cuts"] = "before-cuts"
    increaseFunding: Literal["savings-target-first"] = "savings-target-first"
    increaseDistribution: Literal["equal-dollar-capped"] = "equal-dollar-capped"
    prioritiesFunding: Literal["preferred-then-neutral"] = "preferred-then-neutral"
    balancedFunding: Literal["equal-dollar-all"] = "equal-dollar-all"

    @model_validator(mode="after")
    def conservative_bounds(self):
        if max(self.limitedHistoryReductionBps, self.smallStepReductionBps) > self.maxReductionBps:
            raise ValueError("Limited-history and small-step caps must not exceed the overall cap")
        return self


class PlanMetrics(SnapshotModel):
    allocatedSpendingCents: Cents
    plannedSavingsCents: SignedCents
    targetGapCents: Cents
    aboveTargetCents: Cents


class CategoryEvidence(SnapshotModel):
    id: str
    categoryId: str
    completeMonthRecords: list[MonthlyRecordedSpending]
    observedPositiveMonthIds: list[str]
    positivePurchaseCount: int
    medianPositiveMonthlyPurchasesCents: Cents | None
    sufficientHistoryForBounds: bool
    referenceMethod: Literal["median-positive-monthly-purchase-totals"] = "median-positive-monthly-purchase-totals"


class CategoryChange(SnapshotModel):
    categoryId: str
    name: str
    currentCents: Cents
    proposedCents: Cents
    differenceCents: SignedCents
    maximumReductionCents: Cents
    reason: str
    evidenceIds: list[str]


class IncreaseFulfillment(SnapshotModel):
    categoryId: str
    requestedCents: Cents
    fulfilledCents: Cents
    unfulfilledCents: Cents


class CandidatePlan(SnapshotModel):
    id: Literal["priorities-first", "balanced-adjustments", "smaller-first-step"]
    name: str
    allocations: list[PlanAllocation]
    metrics: PlanMetrics
    additionalPlannedSavingsCents: SignedCents
    changes: list[CategoryChange]
    increaseFulfillment: list[IncreaseFulfillment]
    totalRequestedIncreaseCents: Cents
    totalFulfilledIncreaseCents: Cents
    totalUnfulfilledIncreaseCents: Cents
    totalReductionCents: Cents
    surplusUsedCents: Cents
    evidenceBasis: Literal["recorded-spending-and-preferences", "mixed", "allocation-and-preferences"]
    summary: str
    tradeoffs: list[str]
    assumptions: list[str]


class WhatIfPlansResponse(SnapshotModel):
    contractVersion: VersionOne = 1
    analysis: WhatIfAnalysisResponse
    policy: PlanPolicy
    currentMetrics: PlanMetrics | None
    availableSurplusCents: Cents | None
    totalRequestedIncreaseCents: Cents
    plans: list[CandidatePlan]
    outcome: Literal["plans-generated", "no-adjustment-needed", "missing-income", "missing-savings-target", "no-feasible-adjustment"]
    explanation: str
    evidence: list[CategoryEvidence]
    limitations: list[str]
    narrative: WhatIfNarrative | None = None  # Populated only by the explicit generation endpoint.


def safe(value: int) -> int:
    if not isinstance(value, int) or isinstance(value, bool) or abs(value) > MAX_CENTS:
        raise ValueError("Plan arithmetic exceeds the safe integer cent range")
    return value


def metrics(income: int, target: int, amounts: dict[str, int]) -> PlanMetrics:
    if any(value < 0 for value in amounts.values()):
        raise ValueError("Category budgets cannot be negative")
    allocated = safe(sum(amounts.values()))
    savings = safe(income - allocated)
    return PlanMetrics(allocatedSpendingCents=allocated, plannedSavingsCents=savings,
        targetGapCents=safe(max(0, target - savings)), aboveTargetCents=safe(max(0, savings - target)))


def equal_shares(capacities: dict[str, int], available: int) -> dict[str, int]:
    """Equal dollars with caps, no per-cent loop. Final indivisible cents use sorted IDs.

    Input order and requested amounts do not establish priority. Small requests
    saturate naturally; remaining money is split among unsatisfied requests.
    """
    result = dict.fromkeys(capacities, 0)
    remaining = min(available, sum(capacities.values()))
    active = sorted(key for key, capacity in capacities.items() if capacity > 0)
    while remaining > 0 and active:
        share, extra = divmod(remaining, len(active))
        saturated = [key for key in active if capacities[key] <= share]
        if saturated:
            for key in saturated:
                result[key] = capacities[key]
                remaining -= capacities[key]
            active = [key for key in active if key not in saturated]
        else:
            for index, key in enumerate(active):
                result[key] = share + (index < extra)
            break
    return result


def historical_evidence(analysis: WhatIfAnalysisResponse, policy: PlanPolicy) -> list[CategoryEvidence]:
    complete_ids = {w.id for w in analysis.windows if w.kind == "preceding-calendar-month"}
    evidence = []
    for category in sorted(analysis.categories, key=lambda c: c.category.categoryId):
        if category.categoryStatus != "active":
            continue
        months = [m.model_copy(deep=True) for m in category.months if m.windowId in complete_ids]
        positive = [m for m in months if m.purchaseCount > 0]
        values = sorted(m.positivePurchaseTotalCents for m in positive)
        median = None
        if values:
            middle = len(values) // 2
            median = values[middle] if len(values) % 2 else (values[middle - 1] + values[middle] + 1) // 2
        count = sum(m.purchaseCount for m in positive)
        evidence.append(CategoryEvidence(id=f"category:{category.category.categoryId}", categoryId=category.category.categoryId,
            completeMonthRecords=months, observedPositiveMonthIds=[m.windowId for m in positive], positivePurchaseCount=count,
            medianPositiveMonthlyPurchasesCents=median,
            sufficientHistoryForBounds=len(positive) >= policy.minimumHistoricalMonths and count >= policy.minimumPositivePurchases))
    return evidence


def _candidate(analysis: WhatIfAnalysisResponse, policy: PlanPolicy, evidence: dict[str, CategoryEvidence],
    strategy: str, baseline: dict[str, int], current: PlanMetrics, requested: dict[str, int],
    preferred: set[str], protected: set[str], surplus: int) -> CandidatePlan | None:
    inputs = analysis.planningInputs
    income, target = inputs.incomeCents, inputs.savingsTargetCents
    small = strategy == "smaller-first-step"
    capacities = {}
    for category in inputs.currentAllocations:
        key = category.categoryId
        if category.elasticity == "fixed" or key in protected or key in requested:
            continue
        if not policy.allowNeutralFunding and key not in preferred:
            continue
        record = evidence[key]
        bps = policy.maxReductionBps if record.sufficientHistoryForBounds else policy.limitedHistoryReductionBps
        if small:
            bps = min(bps, policy.smallStepReductionBps)
        capacity = category.budgetCents * bps // 10000
        if record.sufficientHistoryForBounds:
            # Refunds never enlarge this bound. Missing/refund-only months never become zeros.
            floor = (record.medianPositiveMonthlyPurchasesCents * policy.historicalFloorBps + 9999) // 10000
            capacity = min(capacity, max(0, category.budgetCents - floor))
        capacities[key] = capacity
    if small:
        ordered = sorted(capacities, key=lambda key: (key not in preferred, -capacities[key], key))
        capacities = {key: capacities[key] for key in ordered[:policy.smallStepMaxDonors]}

    request_total = safe(sum(requested.values()))
    objective = safe(current.targetGapCents + request_total)
    # A smaller step scales the total objective, not the user's actual target/request.
    # If existing surplus funds all increases, do not invent an inferior half-funded option.
    if small and not (current.targetGapCents == 0 and surplus >= request_total):
        objective = objective * policy.smallStepObjectiveBps // 10000
    needed = max(0, objective - surplus)
    if strategy == "priorities-first":
        cuts = dict.fromkeys(capacities, 0)
        for tier in (True, False):
            tier_caps = {key: value for key, value in capacities.items() if (key in preferred) == tier}
            chosen = equal_shares(tier_caps, needed)
            cuts.update(chosen)
            needed -= sum(chosen.values())
    else:
        cuts = equal_shares(capacities, needed)
    reduction = safe(sum(cuts.values()))
    # Savings target has precedence. No increases consume money needed for it.
    funding = max(0, current.plannedSavingsCents + reduction - target)
    desired_increases = request_total
    if small and not (current.targetGapCents == 0 and surplus >= request_total):
        desired_increases = request_total * policy.smallStepObjectiveBps // 10000
    increases = equal_shares(requested, min(funding, desired_increases))
    amounts = {key: value - cuts.get(key, 0) + increases.get(key, 0) for key, value in baseline.items()}
    if amounts == baseline:
        return None

    # Independently verify the complete candidate before returning it.
    for category in inputs.currentAllocations:
        key = category.categoryId
        amount = safe(amounts[key])
        if amount < 0 or ((category.elasticity == "fixed" or key in protected) and amount != baseline[key]):
            raise ValueError("Generated plan violated a fixed/protected allocation")
        difference = amount - baseline[key]
        if difference > 0 and difference > requested.get(key, 0):
            raise ValueError("Generated plan exceeded a requested increase")
        if difference < 0 and -difference > capacities.get(key, 0):
            raise ValueError("Generated plan exceeded a category reduction bound")
    totals = metrics(income, target, amounts)
    fulfilled = safe(sum(increases.values()))
    if fulfilled and totals.targetGapCents:
        raise ValueError("Increases cannot consume funds required for the savings target")
    names = {c.categoryId: c.name for c in inputs.currentAllocations}
    changes = []
    for key in sorted(amounts):
        difference = safe(amounts[key] - baseline[key])
        if not difference:
            continue
        record = evidence[key]
        if difference > 0:
            reason = "Fulfills part or all of your explicit request for more allocation; it is not inferred from spending."
        else:
            source = "a preferred reduction category" if key in preferred else "a neutral flexible category"
            reason = f"Funds this scenario from {source}, within the configured reduction bound."
        if record.sufficientHistoryForBounds:
            reference = record.medianPositiveMonthlyPurchasesCents
            reason += f" Recorded gross monthly purchase reference: {reference} cents; proposed budget: {amounts[key]} cents."
            if amounts[key] < reference:
                reason += " This allocation would require lower purchases than that recorded reference."
        else:
            reason += " Limited recorded history: this change is based primarily on allocations and preferences."
        changes.append(CategoryChange(categoryId=key, name=names[key], currentCents=baseline[key], proposedCents=amounts[key],
            differenceCents=difference, maximumReductionCents=capacities.get(key, 0), reason=reason, evidenceIds=[record.id]))
    fulfillment = [IncreaseFulfillment(categoryId=key, requestedCents=value,
        fulfilledCents=amounts[key] - baseline[key], unfulfilledCents=value - (amounts[key] - baseline[key]))
        for key, value in sorted(requested.items())]
    strong = sum(evidence[c.categoryId].sufficientHistoryForBounds for c in changes)
    basis = "recorded-spending-and-preferences" if strong == len(changes) else "mixed" if strong else "allocation-and-preferences"
    strategies = {
        "priorities-first": ("Priorities first", "Uses preferred reduction categories before neutral flexible categories."),
        "balanced-adjustments": ("Balanced adjustments", "Shares reductions in equal dollars across eligible flexible categories, subject to their bounds."),
        "smaller-first-step": ("Smaller first step", "Uses smaller bounds and fewer funding categories; it can leave part of the objective unmet."),
    }
    name, summary = strategies[strategy]
    tradeoffs = ["Budget reductions require spending choices; planned savings are not actual or guaranteed savings."]
    if totals.targetGapCents:
        tradeoffs.append(f"The monthly savings target remains short by {totals.targetGapCents} cents.")
    if request_total > fulfilled:
        tradeoffs.append(f"Requested category increases remain unfulfilled by {request_total - fulfilled} cents, separately from any savings gap.")
    if any(c.differenceCents < 0 and c.categoryId not in preferred for c in changes):
        tradeoffs.append("This option also adjusts neutral categories; explicit zero setup contributions are neutral, not protection.")
    return CandidatePlan(id=strategy, name=name,
        allocations=[c.model_copy(update={"budgetCents": amounts[c.categoryId]}, deep=True) for c in inputs.currentAllocations],
        metrics=totals, additionalPlannedSavingsCents=safe(totals.plannedSavingsCents - current.plannedSavingsCents),
        changes=changes, increaseFulfillment=fulfillment, totalRequestedIncreaseCents=request_total,
        totalFulfilledIncreaseCents=fulfilled, totalUnfulfilledIncreaseCents=request_total - fulfilled,
        totalReductionCents=reduction, surplusUsedCents=min(surplus, fulfilled), evidenceBasis=basis,
        summary=summary, tradeoffs=tradeoffs, assumptions=[
            "Full-month budget scenario; no money already spent is recovered and no forecast is made.",
            "Income, savings target, fixed categories, and explicit protection remain unchanged.",
            "Surplus above the savings target funds increases before cuts; the savings target takes precedence.",
            "Multiple increase requests share available funding in equal capped dollars; sorted IDs break indivisible-cent ties.",
            "Reduction percentages and historical floors are configurable scenario bounds, not evidence of affordability.",
        ])


def generate_what_if_plans(analysis: WhatIfAnalysisResponse, policy: PlanPolicy | None = None) -> WhatIfPlansResponse:
    """Pure service. Caller supplies the existing independently validated analysis."""
    policy = policy or PlanPolicy()
    inputs = analysis.planningInputs
    validate_scenario_preferences(inputs.scenarioPreferences, inputs.currentAllocations)
    evidence_list = historical_evidence(analysis, policy)
    evidence = {entry.categoryId: entry for entry in evidence_list}
    baseline = {c.categoryId: c.budgetCents for c in inputs.currentAllocations}
    requested = {p.categoryId: p.requestedIncreaseCents for p in inputs.scenarioPreferences if p.action == "increase"}
    total_requested = safe(sum(requested.values()))
    protected = {p.categoryId for p in inputs.scenarioPreferences if p.action == "protect"}
    scenario_ids = {p.categoryId for p in inputs.scenarioPreferences}
    preferred = {p.categoryId for p in inputs.setupPreferences.entries if inputs.setupPreferences.status == "available"
        and p.reductionPreference == "prioritize" and p.categoryId not in scenario_ids and p.categoryId in baseline}
    preferred.update(p.categoryId for p in inputs.scenarioPreferences if p.action == "reduce")
    limits = [*analysis.limitations,
        "Scenarios concern full-month allocations, not a forecast or recovery of spending already recorded.",
        "Historical reference is the median gross positive-purchase total among observed preceding months with positive purchases; missing and refund-only months are not zero-filled.",
        "Gross purchases rather than net refunds set historical reduction floors; history completeness remains unknown.",
    ]
    current = None
    surplus = None
    candidates = []
    if inputs.incomeCents is None:
        outcome, explanation = "missing-income", "Provide current monthly income before generating allocations."
    elif inputs.savingsTargetCents is None:
        outcome, explanation = "missing-savings-target", "Provide a monthly savings target, including an explicit zero if desired."
    else:
        current = metrics(inputs.incomeCents, inputs.savingsTargetCents, baseline)
        surplus = current.aboveTargetCents
        if not current.targetGapCents and not requested:
            outcome, explanation = "no-adjustment-needed", "The current allocation meets the savings target and no category increases were requested."
        else:
            seen = set()
            for strategy in ("priorities-first", "balanced-adjustments", "smaller-first-step"):
                candidate = _candidate(analysis, policy, evidence, strategy, baseline, current, requested, preferred, protected, surplus)
                if candidate is None:
                    continue
                key = tuple(sorted((c.categoryId, c.budgetCents) for c in candidate.allocations))
                if key not in seen:
                    candidates.append(candidate)
                    seen.add(key)
            outcome = "plans-generated" if candidates else "no-feasible-adjustment"
            explanation = ("Compare distinct bounded scenarios; fulfillment and remaining savings gaps are reported separately."
                if candidates else "No changed allocation can be produced within the fixed/protected categories and configured bounds.")
    return WhatIfPlansResponse(analysis=analysis.model_copy(deep=True), policy=policy.model_copy(deep=True),
        currentMetrics=current, availableSurplusCents=surplus, totalRequestedIncreaseCents=total_requested,
        plans=candidates, outcome=outcome, explanation=explanation, evidence=evidence_list, limitations=limits)


@router.post("/what-if/plans", response_model=WhatIfPlansResponse)
async def what_if_plans(body: WhatIfAnalysisRequest, request: Request) -> WhatIfPlansResponse:
    try:
        settings = request.app.state.settings
        result = generate_what_if_plans(analyze_what_if(body), settings.what_if_policy)
        result.narrative = await explain_plans(result, getattr(request.app.state, 'what_if_llm', None),
            enabled=getattr(settings, 'what_if_llm_enabled', True), timeout_seconds=getattr(settings, 'what_if_llm_timeout_seconds', 90))
        return result
    except (ValueError, OverflowError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
