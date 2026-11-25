"""Version 1 wire contract matching src/lib/whatIfRecommendationInput.ts.

Money is safe-integer USD cents, unlike the existing dollar/Decimal analysis API.
Client provenance/eligibility labels are declarations, not server attestations.
"""

import math
import re
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import AfterValidator, Field, model_validator

from app.spending_analysis import SnapshotModel

MAX_CENTS = 9_007_199_254_740_991
Cents = Annotated[int, Field(ge=0, le=MAX_CENTS)]
SignedCents = Annotated[int, Field(ge=-MAX_CENTS, le=MAX_CENTS)]
Revision = Annotated[int, Field(ge=1, le=MAX_CENTS)]
VersionOne = Annotated[int, Field(ge=1, le=1)]
CategoryStatus = Literal["active", "archived", "unknown"]
Exclusion = Literal["unconfirmed", "unknown-category", "future-dated"]


def nonblank(value: str) -> str:
    if not value.strip():
        raise ValueError("IDs and names must not be blank")
    return value  # Preserve exact identities; never silently trim/reassign them.


TextId = Annotated[str, AfterValidator(nonblank)]
Month = Annotated[str, Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")]


def parse_timestamp(value: str) -> datetime:
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})", value):
        raise ValueError("Use an ISO timestamp including seconds and a UTC offset")
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise ValueError("Timestamp must include a timezone")
    return parsed


def valid_timestamp(value: str) -> str:
    parse_timestamp(value)
    return value


Timestamp = Annotated[str, AfterValidator(valid_timestamp)]


def valid_timezone(value: str) -> str:
    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise ValueError("Use a valid IANA timezone") from exc
    return value


Timezone = Annotated[str, AfterValidator(valid_timezone)]


def finite_value(value: int | float) -> int | float:
    try:
        finite = math.isfinite(value)
    except OverflowError:
        finite = False
    if not finite or value < 0:
        raise ValueError("Recorded values must be finite and nonnegative")
    return value


RecordedValue = Annotated[int | float, AfterValidator(finite_value)]


def unique(values: list[str], label: str) -> None:
    if len(set(values)) != len(values):
        raise ValueError(f"Duplicate {label} IDs")


class PlanAllocation(SnapshotModel):
    categoryId: TextId
    name: TextId
    emoji: str
    elasticity: Literal["fixed", "elastic"]
    recurring: bool
    budgetCents: Cents


class Preference(SnapshotModel):
    categoryId: TextId
    categoryStatus: CategoryStatus
    recordedValue: RecordedValue
    contributionCents: Cents | None
    reductionPreference: Literal["prioritize", "explicit-zero", "uninterpreted"]


class MissingPreferences(SnapshotModel):
    status: Literal["missing"]
    reason: Literal["no-savings-plan", "no-preference-record"]
    entries: list[Preference] = Field(max_length=0)


class AvailablePreferences(SnapshotModel):
    status: Literal["available"]
    semantics: Literal["income-share-dollars"]
    entries: list[Preference]

    @model_validator(mode="after")
    def consistent_amounts(self):
        for entry in self.entries:
            scaled = Decimal(str(entry.recordedValue)) * 100
            if entry.contributionCents is None or abs(scaled - entry.contributionCents) > Decimal("0.000001"):
                raise ValueError("Dollar preferences must match their whole-cent contributions")
            expected = "prioritize" if entry.contributionCents > 0 else "explicit-zero"
            if entry.reductionPreference != expected:
                raise ValueError("Preference must distinguish positive contributions from explicit zero")
        return self


class AmbiguousPreferences(SnapshotModel):
    status: Literal["ambiguous"]
    semantics: Literal["legacy-percentage"]
    reason: Literal["percentage-basis-not-recorded"]
    entries: list[Preference]

    @model_validator(mode="after")
    def preserve_percentages(self):
        for entry in self.entries:
            if entry.recordedValue > 100 or entry.contributionCents is not None or entry.reductionPreference != "uninterpreted":
                raise ValueError("Legacy percentages must remain uninterpreted values from 0 to 100")
        return self


class UnsupportedPreferences(SnapshotModel):
    status: Literal["unsupported"]
    allocationMethod: str
    entries: list[Preference]

    @model_validator(mode="after")
    def uninterpreted(self):
        if self.allocationMethod == "income-share":
            raise ValueError("income-share is a supported allocation method")
        if any(e.contributionCents is not None or e.reductionPreference != "uninterpreted" for e in self.entries):
            raise ValueError("Unsupported preferences cannot be interpreted as money or priorities")
        return self


Preferences = Annotated[MissingPreferences | AvailablePreferences | AmbiguousPreferences | UnsupportedPreferences,
                        Field(discriminator="status")]


class OriginalPreference(SnapshotModel):
    categoryId: TextId
    contributionCents: Cents


class OriginalSnapshot(SnapshotModel):
    capturedAt: Timestamp
    effectiveMonth: Month
    categoryRevision: Revision
    incomeCents: Cents
    savingsTargetCents: Cents
    savingsMode: Literal["percent", "amount"]
    savingsValue: RecordedValue
    preferences: list[OriginalPreference]
    allocations: list[PlanAllocation]

    @model_validator(mode="after")
    def historical_references(self):
        ids = [a.categoryId for a in self.allocations]
        unique(ids, "original category")
        unique([p.categoryId for p in self.preferences], "original preference")
        if any(p.categoryId not in ids for p in self.preferences):
            raise ValueError("Original preferences must reference original allocations")
        if self.savingsMode == "percent":
            if self.savingsValue > 100:
                raise ValueError("Original savings percentage must be at most 100")
        elif not isinstance(self.savingsValue, int) or self.savingsValue > MAX_CENTS:
            raise ValueError("Original dollar-mode savingsValue must be safe integer cents")
        return self


class PendingOriginal(SnapshotModel):
    status: Literal["pending"]


class UnavailableOriginal(SnapshotModel):
    status: Literal["unavailable"]
    reason: Literal["legacy-data"]


class CapturedOriginal(SnapshotModel):
    status: Literal["captured"]
    snapshot: OriginalSnapshot


Original = Annotated[PendingOriginal | UnavailableOriginal | CapturedOriginal, Field(discriminator="status")]


class InputContext(SnapshotModel):
    capturedAt: Timestamp
    timezone: Timezone
    categoryRevision: Revision | None
    setupConfirmed: bool


class InputSources(SnapshotModel):
    allocations: Literal["backend-category-cache"]
    financesAndPreferences: Literal["local-settings"]
    transactions: Literal["local-transactions"]
    originalSetup: Literal["local-plan-foundation"]


class InputTransaction(SnapshotModel):
    id: TextId
    categoryId: TextId
    categoryStatus: CategoryStatus
    description: str
    date: Timestamp
    amountCents: SignedCents
    confirmed: bool
    analysisEligibility: Literal["eligible", "excluded"]
    exclusionReasons: list[Exclusion]


class InputHistory(SnapshotModel):
    completeness: Literal["unknown"]
    analysisWindow: None
    transactions: list[InputTransaction]


class IncreasePreference(SnapshotModel):
    categoryId: TextId
    action: Literal["increase"]
    requestedIncreaseCents: Annotated[int, Field(gt=0, le=MAX_CENTS)]


class ReducePreference(SnapshotModel):
    categoryId: TextId
    action: Literal["reduce"]


class ProtectPreference(SnapshotModel):
    categoryId: TextId
    action: Literal["protect"]


ScenarioPreference = Annotated[IncreasePreference | ReducePreference | ProtectPreference, Field(discriminator="action")]


def validate_scenario_preferences(preferences: list[ScenarioPreference], allocations: list[PlanAllocation]) -> None:
    unique([p.categoryId for p in preferences], "scenario preference (conflicting or repeated instructions)")
    active = {c.categoryId: c for c in allocations}
    for preference in preferences:
        category = active.get(preference.categoryId)
        if category is None:
            raise ValueError("Scenario preferences must reference active categories")
        if category.elasticity == "fixed" and preference.action != "protect":
            raise ValueError("Fixed categories can be protected but cannot be increased or reduced")


class WhatIfAnalysisRequest(SnapshotModel):
    contractVersion: VersionOne
    context: InputContext
    sources: InputSources
    incomeCents: Cents | None
    savingsTargetCents: Cents | None
    currentAllocations: list[PlanAllocation]
    archivedCategories: list[PlanAllocation]
    archiveAvailability: Literal["recorded", "not-recorded"]
    setupPreferences: Preferences
    originalSetup: Original
    history: InputHistory
    scenarioPreferences: list[ScenarioPreference] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_ids(self):
        unique([c.categoryId for c in self.currentAllocations + self.archivedCategories], "category")
        unique([p.categoryId for p in self.setupPreferences.entries], "preference")
        unique([t.id for t in self.history.transactions], "transaction")
        if self.archiveAvailability == "not-recorded" and self.archivedCategories:
            raise ValueError("An unrecorded archive cannot contain categories")
        validate_scenario_preferences(self.scenarioPreferences, self.currentAllocations)
        return self
