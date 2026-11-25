"""Read-only fictional fixtures. Prints JSON; never calls APIs or touches user storage."""

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'backend'))
from app.what_if_models import WhatIfAnalysisRequest

DATA = json.loads(Path(__file__).with_name("scenarios.json").read_text())


def snapshot(scenario="increase", *, captured_at=None, timezone="America/Chicago", revision=2):
    instant = datetime.fromisoformat((captured_at or datetime.now().astimezone().isoformat()).replace("Z", "+00:00"))
    if instant.tzinfo is None:
        raise ValueError("Capture timestamp must include an offset")
    zone = ZoneInfo(timezone)
    now = instant.astimezone(zone)
    option = DATA["scenarios"][scenario]
    allocations = DATA["categories"]
    preferences = [{"categoryId": key, "categoryStatus": "active", "recordedValue": cents / 100,
        "contributionCents": cents, "reductionPreference": "prioritize"} for key, cents in DATA["setupContributionsCents"].items()]
    transactions = []
    index = now.year * 12 + now.month - 1
    for offset in (-3, -2, -1):
        year, month = divmod(index + offset, 12)
        for key, total in DATA["recordedMonthlyPurchaseTotalsCents"].items():
            for part, day in enumerate((7, 21)):
                amount = total // 2 + (total % 2 if part == 0 else 0)
                transactions.append({"id": f"demo-{year}-{month + 1}-{key}-{part}", "categoryId": key,
                    "categoryStatus": "active", "description": f"Fictional {key} purchase", "date": datetime(year, month + 1, day, 12, tzinfo=zone).isoformat(),
                    "amountCents": amount, "confirmed": True, "analysisEligibility": "eligible", "exclusionReasons": []})
    captured = instant.isoformat()
    month = f"{now.year:04d}-{now.month:02d}"
    value = {"contractVersion": 1, "context": {"capturedAt": captured, "timezone": timezone, "categoryRevision": revision, "setupConfirmed": True},
        "sources": {"allocations": "backend-category-cache", "financesAndPreferences": "local-settings", "transactions": "local-transactions", "originalSetup": "local-plan-foundation"},
        "incomeCents": DATA["incomeCents"], "savingsTargetCents": option["targetCents"], "currentAllocations": allocations,
        "archivedCategories": [], "archiveAvailability": "recorded", "setupPreferences": {"status": "available", "semantics": "income-share-dollars", "entries": preferences},
        "originalSetup": {"status": "captured", "snapshot": {"capturedAt": captured, "effectiveMonth": month,
            "categoryRevision": revision, "incomeCents": DATA["incomeCents"], "savingsTargetCents": option["targetCents"],
            "savingsMode": "amount", "savingsValue": option["targetCents"],
            "preferences": [{"categoryId": p["categoryId"], "contributionCents": p["contributionCents"]} for p in preferences], "allocations": allocations}},
        "history": {"completeness": "unknown", "analysisWindow": None, "transactions": transactions}, "scenarioPreferences": option["preferences"]}
    return WhatIfAnalysisRequest.model_validate(value).model_dump(mode="json")


def storage(snapshot):
    allocations = snapshot["currentAllocations"]
    return {"schemaVersion": 2, "state": {
        "categories": [{"id": c["categoryId"], "name": c["name"], "emoji": c["emoji"], "budget": c["budgetCents"] / 100,
            "elasticity": c["elasticity"], "recurring": c["recurring"]} for c in allocations],
        "categoryRevision": snapshot["context"]["categoryRevision"], "categoriesMigrated": True, "archivedCategories": [], "categoryAppliedMonth": None,
        "transactions": [{"id": t["id"], "categoryId": t["categoryId"], "description": t["description"], "amount": t["amountCents"] / 100,
            "date": t["date"], "confidence": 1, "confirmed": True} for t in snapshot["history"]["transactions"]],
        "recommendations": [], "notifications": [], "goals": [], "planFoundation": {"schemaVersion": 1, "originalSetup": snapshot["originalSetup"]},
        "settings": {"onboarded": True, "monthlyIncome": snapshot["incomeCents"] / 100, "notifications": {},
            "monthlySavingsPlan": {"month": snapshot["originalSetup"]["snapshot"]["effectiveMonth"], "incomeCents": snapshot["incomeCents"],
                "target": snapshot["savingsTargetCents"] / 100, "mode": "amount", "value": snapshot["savingsTargetCents"] / 100,
                "allocationMethod": "income-share", "overrides": {p["categoryId"]: p["contributionCents"] / 100 for p in snapshot["setupPreferences"]["entries"]}}}}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scenario", choices=DATA["scenarios"], default="increase")
    parser.add_argument("--format", choices=("snapshot", "storage", "console"), default="snapshot")
    parser.add_argument("--timezone", default="America/Chicago")
    parser.add_argument("--as-of")
    parser.add_argument("--revision", type=int, default=2)
    args = parser.parse_args()
    result = snapshot(args.scenario, captured_at=args.as_of, timezone=args.timezone, revision=args.revision)
    if args.format == "console":
        print("localStorage.setItem('budget-planner:local-demo:v1', " + json.dumps(json.dumps(storage(result))) + "); location.href='/what-if';")
    else:
        print(json.dumps(storage(result) if args.format == "storage" else result))
