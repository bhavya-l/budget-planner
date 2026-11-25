# Jev classification backend

The backend also provides a shared Ollama generation client for new features.
See [local LLM setup and teammate integration examples](LOCAL_LLM.md).
It supports text and validated Pydantic responses; feature prompts and routes
remain in their respective modules.

A minimal Python 3.11+ / FastAPI backend for the purchase-classification flow.

```text
backend/
  app/
    __init__.py
    main.py             FastAPI app, settings, CORS, router registration
    category.py         GET/PUT /api/categories and persistent shared store
    default_categories.json  legacy example for demo/manual fixtures (not seeded)
    classification.py   POST /api/classify and text-only request/response models
  .env.example          server-side configuration template
  pyproject.toml        Python dependencies
  README.md
```

## Run locally

From the repository root:

```bash
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install -e ./backend
cp backend/.env.example backend/.env
cd backend
.venv/bin/python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Interactive API documentation is available at `http://127.0.0.1:8000/docs`.
Configuration loads from `backend/.env`; environment variables override it.
`CORS_ORIGINS` is a JSON array of allowed browser origins, defaulting to
`["http://localhost:8081"]`. Keep `TYPESAFE_API_KEY` on the server only.

## Current scope

`POST /api/what-if/plans` accepts the same version-1 snapshot as analysis, plus an
optional `scenarioPreferences` array. Existing requests without it remain valid.
Each entry is exactly one of:

```json
[
  { "categoryId": "dining", "action": "increase", "requestedIncreaseCents": 10000 },
  { "categoryId": "shopping", "action": "reduce" },
  { "categoryId": "groceries", "action": "protect" }
]
```

Increase amounts must be positive safe-integer USD cents. Repeated/conflicting
instructions and archived/unknown references return 422. Fixed categories can be
protected but cannot be increased or reduced. Explicit scenario instructions
override setup preferences for the same category. Positive interpreted setup
contributions otherwise mark preferred donors; explicit zero is neutral, not
protection. Legacy/unsupported setup values establish no priorities. Increasing
a category excludes it from funding cuts. Preferences are never ranked by amount.
The TypeScript builder accepts these optional instructions in its context argument;
it validates/copies them without saving them. What-if now provides temporary
increase/reduce/protect controls and explicitly fetches plans on Generate plans.

### Grounded What-if explanations

`POST /api/what-if/plans` runs Python analysis/generation, then the existing
backend `OllamaClient.generate_structured` transport. `WHAT_IF_LLM_ENABLED`
defaults to true. `WHAT_IF_LLM_MODEL` optionally overrides `OLLAMA_MODEL`;
`WHAT_IF_LLM_TIMEOUT_SECONDS` defaults to 90 seconds (maximum 180). The frontend
allows 190 seconds. No credentials or model calls are placed in the frontend.

The version-1 response adds `narrative`: `source: "llm" | "fallback"`,
`fallbackReason`, `model`, per-plan summaries/explanations/practical suggestions/
tradeoffs with verified category/evidence IDs, and a supported `preferenceMatch`.
The LLM chooses snapshot-specific approved catalog IDs, rather than unrestricted
prose or amounts. It receives the validated goals, preferences, proposed changes,
fulfillment metrics, and historical evidence. The server checks complete plan
coverage, reference sets, mandatory history limitations, approved statements, and
supported preference matches. All required tradeoffs are retained. Python owns
financial values, which the frontend independently verifies and renders.

Preference matches minimize target gap, then unfulfilled increases, then cuts
outside preferred categories, then total cuts; the model can select among tied
supported candidates. This is a match to stated objectives among these options,
not a universally best or proven affordable plan. Suggestions are intentionally
bounded to reviewing optional purchases and tracking the proposed allocations.

Timeouts, unavailable models, malformed/unsupported output, disabled generation,
oversized model context, and no-plan outcomes return deterministic fallback
explanations with a safe reason, never provider error bodies. The UI distinguishes
AI from standard explanations; diagnostics remain in the response. Explanations
describe original proposals only after customization. Only explicit generation
calls the model; the pure generator, analysis endpoint, drafts, rebalancing,
adoption/recovery, and reload do not. No narrative persistence is introduced.

See [repeatable isolated demos](../demo/what-if/README.md), including genuine
Ollama and deliberate fallback instructions.

The pure `generate_what_if_plans(analysis, policy)` service and endpoint produce up
to three distinct full-month allocation scenarios. Priorities first uses preferred
donors before neutral ones. Balanced adjustments shares cuts in equal dollars
among eligible donors, subject to caps. Smaller first step scales the combined
savings-gap/increase objective to 50%, limits cuts to one donor, and uses smaller
bounds. It still reports the original target and full requested increases.
Duplicate and unchanged allocations are omitted. If surplus alone funds all
requests, the smaller option does not manufacture a partially funded alternative.

Product defaults are explicit scenario assumptions, not affordability judgments:

- Reductions are capped at 10% of each saved flexible budget with sufficient
  recorded history, or 5% with limited history; the smaller step uses at most 5%.
- Sufficient history means at least two preceding months with positive purchases
  and at least three positive purchases across them. Current partial-month records
  do not establish this reference. Missing/refund-only months are not zero-filled.
- The historical reference is the median of positive monthly purchase totals
  from observed preceding months, rounded half up to cents. A proposed allocation
  cannot be reduced below 90% of that reference when history is sufficient. Refunds
  remain in the analysis's net totals but never create extra reduction capacity.
- These are bounds on optional scenarios, not proof a reduction is achievable.
  Lower-history plans are explicitly allocation/preference based.
- Surplus above the unchanged savings target funds requested increases before
  cuts. Savings gaps take precedence over increases. When bounds are insufficient,
  a plan can leave a savings gap or partially fund requests, reported separately.
- Multiple requests share funding in equal dollars, capped at each request.
  Unsatisfied requests share the remainder. Stable sorted category IDs break
  indivisible-cent ties only; request order and amounts establish no priority.
- Smaller-step donors are selected by preferred status, then available bounded
  capacity, then stable ID. Categories are never cut to zero to force feasibility.
- A missing income/target produces an explicit no-plan outcome; zero is valid.
  A met target with no requested increases produces `no-adjustment-needed` rather
  than unnecessary cuts. A met target with requests can produce reallocations.

Configure bounds and strategy settings with `WHAT_IF_POLICY` JSON in the backend
environment, or pass a `PlanPolicy` to the pure service. For example:

```dotenv
WHAT_IF_POLICY={"maxReductionBps":1000,"limitedHistoryReductionBps":500,"smallStepReductionBps":500,"historicalFloorBps":9000,"smallStepObjectiveBps":5000,"minimumHistoricalMonths":2,"minimumPositivePurchases":3,"smallStepMaxDonors":1}
```

Basis points use 10000 = 100%. Small-step/limited-history caps must not exceed the
overall cap, which must be below 100%. Set `allowNeutralFunding` to false to allow
funding cuts only in explicitly preferred categories. Required funding invariants
remain explicit fixed choices
in `PlanPolicy` (surplus before cuts, savings target first, equal capped dollars),
not client-controlled behavior. The response echoes the effective policy.

The response includes `analysis`, `policy`, `currentMetrics`, `availableSurplusCents`,
`evidence`, `plans`, an `outcome`/explanation, and limitations. Each plan includes
all allocations, verified metrics/differences, evidence-linked changes, per-category
and total increase fulfillment, reductions/surplus funding, and deterministic
explanations/tradeoffs/assumptions. Safe integer bounds also apply to aggregate
budgets, objectives, savings gaps, and differences. Invalid/overflowing arithmetic
returns 422. All results are planned allocations, not forecasts, recovered spending,
or actual/guaranteed savings. The service performs no database/provider calls or
writes. The frontend comparison fetches this endpoint, validates the response and
rechecks its numbers with shared calculations. It derives the endpoint from
`EXPO_PUBLIC_CATEGORIES_URL` and allows localhost/private HTTP only in development,
matching the existing transport. No new frontend environment variable is needed.
Preference changes cancel pending requests and clear stale results; changed saved
inputs retain drafts/reviews as outdated references and block adoption until a fresh
comparison. Errors never fall back to demo alternatives. LLM wording remains separate.
Customization edits independent in-memory drafts; editing itself never saves.
Editing does not call this backend or change its inputs. The frontend recalculates
savings, deficits, target gaps, and increase fulfillment from the draft itself.
Unfinished/invalid amounts pause the displayed totals rather than becoming zero.

The local **Rebalance remaining categories** action closes only the draft savings
gap. It keeps manual edits, temporary locks, fixed/protected allocations, and
increase-request categories unchanged. Users may explicitly release a manual edit
for rebalancing. Eligible cuts use the returned policy's percentage bounds and
historical gross-purchase floors, anchored to saved budgets, so repeated actions
cannot compound percentage reductions. Priorities-first uses preferred donors
before neutral donors; balanced uses capped equal-dollar shares; the smaller step
uses its lower cap and at most its configured donor count per action. No funded
category is automatically forced to zero. Insufficient capacity leaves an explicit
gap. Rebalancing does not automatically fulfill missing category increases.
Manual amounts can depart from generated bounds; original proposal evidence and
tradeoffs are labeled as reference, not validation of the edited draft. Per-plan
drafts/locks survive switching alternatives; preference changes or screen closure
clear them. Saved-input changes retain outdated drafts read-only for recovery.
Income, target, original setup, and saved budgets stay unchanged during editing.
Reset draft restores the proposal and clears manual edits/locks.

### Following a What-if plan

Moving to **Review and follow** captures an immutable review of the exact allocations, current
category revision, backend address, and relevant financial-input identity. The
compact review identifies the shared-backend effect and requires explicit
acknowledgment of a savings shortfall or deficit. Only **Follow this plan** on
that final review submits the full list to the existing atomic, revision-checked
`PUT /api/categories`. Category IDs/metadata and fixed/scenario-protected amounts
are revalidated. Income, target, original setup, transactions, personal goals, and
setup preferences are never changed or automatically allocated. Draft locks and
scenario overrides remain temporary. Amounts that cannot round-trip exactly
through the existing dollar-valued category API are rejected before submission.

The provider serializes category operations and checks the reviewed identity and
revision without silently substituting a newer revision. Edits invalidate a review;
pending saves disable conflicting controls. HTTP validation/conflict rejections do
not update the local category cache. A lost/invalid response or potentially
committed server failure triggers one GET recovery check, never another PUT. If
the backend's newer revision matches the reviewed categories exactly, the app
reconciles the authoritative snapshot. Otherwise it preserves the draft/review and
requires checking/fresh review. **Check saved plan (no new save)** performs GET-only
recovery. If the old backend baseline is confirmed unchanged, **Review changes
again** resets acknowledgment; different/unavailable state requires recovery or an
explicit refresh/new comparison. The category revision protects subsequent retries
from applying the old write twice.

After confirmation, the store synchronizes the backend snapshot and queues the
merged local state to the existing AsyncStorage key. A local write failure is a
confirmed backend save with a cache warning, not a failed adoption. **Retry local
cache saving** writes only local storage. A delayed result never replaces an already
newer category revision. Other local inputs changed during recovery are preserved
and flagged. Successful adoption clears obsolete generated plans/drafts. Reviews
and recovery receipts remain in memory only; no plan-history storage is introduced.
On reload, the backend remains authoritative for categories/budgets. Backend
category updates and local financial settings are separate stores, not a distributed
transaction. Reset retains its existing full-run behavior and clears the setup snapshot.

`POST /api/what-if/analysis` accepts the version-1 JSON snapshot produced by
`src/lib/whatIfRecommendationInput.ts`. It validates safe-integer USD cents,
timestamps, IANA timezone, IDs, preference semantics, and original-setup metadata.
It is read-only: it does not access the category database, store transactions,
call a model, generate plans, or change budgets/goals. Supplied category revisions
describe the snapshot; they are not checked against the live database.

The version-1 response contains `planningInputs`, four local-calendar `windows`
(three preceding calendar months and the current partial month), per-category
`categories`, `overall` recorded totals, normalized `transactions`, `exclusions`,
`outsideAnalysisWindowIds`, and `limitations`. The current window includes the
capture instant; preceding windows end exclusively at the next month's start.
No history is discarded or reassigned. Eligibility and active/archived/unknown
category status are recomputed independently of client flags.

Only confirmed, known-category entries at/before capture and inside these windows
contribute to results. Archived-category entries remain in historical and overall
totals. Refunds reduce net spending; `refundTotalCents` is their positive magnitude.
`purchaseCount` counts positive purchases only. `averagePositivePurchaseCents`
excludes refunds/zero entries and rounds half up to a whole cent. A category/month
with no eligible records has null monetary totals, not an assertion of zero
spending. Observed zero-dollar entries can establish a recorded net total of zero.
History completeness is always unknown. Differences are reported only between
adjacent preceding months with eligible records in both, never against a partial
month; these describe recorded totals rather than verified changes in habits.

`planningInputs` preserves missing versus zero income/targets, the original setup,
and current allocations (already reduced during setup). Dollar contributions are
soft priorities, not ranked preferences or mandatory cuts. Legacy percentage and
unsupported preferences remain uninterpreted. Invalid input or unsafe spending
aggregates return 422. The endpoint is available in `/docs`; the plan-generation
endpoint above consumes this analysis internally for the connected frontend comparison.

`GET /api/categories` returns `{ revision, categories }` from the persistent shared
SQLite store. `PUT /api/categories` saves additions/edits with revision conflict
checks. The frontend and Jev use this same list. See [category API and migration](CATEGORIES.md).

`POST /api/classify` accepts only `{ "text": "..." }` and returns
`{ "categoryId": "...", "confidence": 0.75, "ranked": [{ "categoryId": "...", "confidence": 0.75 }, ...] }`.
`ranked` lists every category with its probability, best match first, and drives
the ranked suggestions on the app's Add an entry screen. A null category ID means
clarification is needed. Classification uses the current category IDs and names as
Jev Choice criteria. No transactions are stored by the backend.

Set `TYPESAFE_API_KEY` in `backend/.env` and restart the backend to enable the call.
The key stays server-side. Missing/rejected credentials return 503, upstream
failures or malformed answers return 502, rate limits return 429, and timeouts
return 504. Invalid purchase bodies return 422. Provider calls have a 12-second
overall deadline with no automatic retries.

See [the API contracts](../docs/PURCHASE_CLASSIFICATION.md) for examples. Real
user-specific category storage and authentication remain future work. This is
currently a local development prototype.

Production requests and purchase classification require HTTPS. Category and
recommendation requests also support localhost/private LAN HTTP in development.
For classification, expose port 8000 through an HTTPS tunnel/reverse proxy and
set the root `.env.local` to:

```dotenv
EXPO_PUBLIC_CLASSIFICATION_URL=https://<host>/api/classify
EXPO_PUBLIC_CATEGORIES_URL=https://<host>/api/categories
```

Restart Expo after changing the URL. The backend must be reachable at both configured URLs. No test files or test dependencies are included.

## Deterministic spending analysis (Python module)

`app.spending_analysis.analyze_snapshot()` is a callable analysis service, separate
from transaction classification. It does not register an HTTP endpoint, read the
mock category file, make network requests, save data, generate recommendations or
notifications, or change the frontend. The caller supplies the user's snapshot.

The snapshot has `categories`, `transactions`, and optional `goals` arrays, matching
the corresponding fields in `src/lib/types.ts` and the shared AppState. Monthly
budgets already live in `Category.budget`; there is no second budget source.
The existing backend `Category` model is reused with an analysis-specific optional
budget. Transactions and goals use the frontend field names and data shapes.
Select those three arrays from a full AppState rather than passing unrelated state.

For example, from an installed backend environment:

```python
from datetime import datetime, timezone
from app.spending_analysis import analyze_snapshot

snapshot = {
    "categories": [{
        "id": "dining", "name": "Dining", "emoji": "", "budget": 300,
        "elasticity": "elastic", "recurring": False,
    }],
    "transactions": [{
        "id": "t1", "description": "Lunch", "amount": 240,
        "categoryId": "dining", "date": "2026-11-09T15:00:00Z",
        "confidence": 1, "confirmed": True,
    }],
    "goals": [{
        "id": "g1", "name": "Emergency fund", "target": 1000,
        "saved": 100, "monthlyContribution": 50,
    }],
}
analysis = analyze_snapshot(
    snapshot,
    timezone_name="America/Chicago",
    as_of=datetime(2026, 11, 9, 18, tzinfo=timezone.utc),
)
print(analysis.model_dump_json(indent=2))
```

This produces Dining spending of `240.00`, utilization of `80.00` percent,
remaining budget of `60.00`, and `21` days remaining in November. Omit `as_of`
to use the current instant; it can be injected for reproducible calculations.

Calculation rules:

- An explicit IANA timezone such as `America/Chicago` determines the current
  calendar month. The `tzdata` dependency supplies timezone rules on Windows.
  `as_of` must be timezone-aware; server-local time is never assumed.
- Date-only transactions (`YYYY-MM-DD`) represent local calendar days. ISO
  timestamps must contain `Z` or an explicit UTC offset; they are converted to
  the user's timezone before deciding which month they belong to.
- Include entries from the month's first day through the analysis date/instant.
  Prior months and future entries, including timestamps later today, are excluded.
  Both confirmed and unconfirmed recorded entries count, matching the frontend's
  current spending totals. No classification or confidence filtering occurs.
- Sum each category's transaction amounts with `Decimal` arithmetic. Input amounts
  are rounded individually to cents using half-up rounding. Refunds/credits are
  negative amounts and reduce net spending. Utilization is `spent / budget * 100`,
  rounded to two decimal places. It can exceed 100% or be negative after refunds.
- Remaining budget is `budget - spent`. Negative results indicate spending over
  budget; they are not clamped to zero.
- An omitted or `null` budget means unknown: budget, utilization, and remaining
  budget are `null`. An explicit zero budget has undefined (`null`) utilization,
  but its remaining amount can still be calculated as `0 - spent`.
- Every category appears in the result, including categories with no entries.
  Empty transactions produce zero spending; an entirely empty snapshot is valid.
- `periodStart`/`periodEnd` are inclusive local calendar dates. `daysRemaining`
  counts calendar days after today, matching frontend `daysLeftInMonth`: zero on
  the month's last day. Month lengths, leap years and DST use calendar rules.
- Goals are validated and returned unchanged in value; no goal allocation or
  recommendation calculation is performed at this stage.

Invalid snapshots raise Pydantic `ValidationError`: duplicate IDs, unknown category
references, invalid dates, naive timestamps, nonfinite amounts, strings/booleans
used as money, negative budgets/goal amounts, or monetary values beyond the
supported absolute limit of one trillion. Missing required transaction/category/
goal fields also fail validation. Financial validation applies to all entries,
including entries outside the current period, rather than silently skipping bad data.
Invalid timezone names or naive `as_of` values raise `ValueError`.

The function accepts a dictionary or validated `BudgetSnapshot`, and returns a
`SpendingAnalysis` Pydantic model with per-category `categoryId`, `name`, `budget`,
`spent`, `budgetUtilizationPercent`, `remainingBudget`, and `transactionCount`.
Python callers receive exact `Decimal` values. Pydantic JSON serialization emits
decimal strings (for example `"240.00"`) to preserve precision, and `null` for
undefined values. No input data is mutated.

## Step 2: recommendation candidates (Python module)

`app.recommendation_candidates.generate_candidates(analysis)` accepts the validated
`SpendingAnalysis` returned by Step 1. It reuses `CategorySpending` directly and
does not inspect transactions or recalculate spending totals. This is an analysis
stage only: no endpoints, LLM calls, notifications, persistence, frontend changes,
or automatic budget adjustments are introduced.

Rules for categories with a positive, known budget:

| Condition | `recommendationType` | `priority` |
| --- | --- | --- |
| Spending below 80% | No candidate | — |
| Spending at least 80% but below budget | `approaching_budget` | `low` |
| Spending exactly equals budget | `budget_reached` | `medium` |
| Spending greater than budget | `budget_exceeded` | `high` |

Comparisons use exact `Decimal` amounts (`spent * 100 >= budget * 80`), never the
rounded `budgetUtilizationPercent` field. For example, 7,999.99 of 10,000 may
display as 80.00% but does not qualify. Negative net spending from refunds, missing
budgets, and zero budgets produce no candidate. Over-budget remaining amounts
stay negative. Financial goals remain in Step 1 output but are not used for these
category-threshold rules.

Each `RecommendationCandidate` contains `id`, `categoryId`, `categoryName`,
`recommendationType`, `priority`, `periodStart`, `periodEnd`, `spent`, `budget`,
`remainingBudget`, a predefined nonjudgmental `message`, and `evidence`. Money
values are copied from analysis. Evidence includes amounts, the exact condition,
and period/as-of information. Python values are `Decimal`; JSON emits decimal
strings, matching Step 1. Candidate records are separate from the frontend's
existing `Recommendation` interface, which remains unchanged.

IDs combine the recommendation type and a SHA-256 digest of the JSON-encoded
category ID, period start/end, and type. They do not contain varying amounts,
category names, or the time of generation. Repeated calls return the same ID;
changing amounts within one threshold condition preserves it. Changing the
category ID, period, or condition changes it. Exactly matching duplicate category
rows collapse, and conflicting rows for one category ID raise `ValueError`.
Results sort by high/medium/low priority, then category ID, regardless of input
order. Deduplication is within each call; no stored notification state is involved.

Continue the Step 1 example above with:

```python
from app.recommendation_candidates import generate_candidates

candidates = generate_candidates(analysis)
for candidate in candidates:
    print(candidate.model_dump_json(indent=2))
```

The example produces:

```json
{
  "id": "approaching_budget:369522ef11bde4a44b5705039f88539aa03ab4dfd36d33500d1f479a11aa30b4",
  "categoryId": "dining",
  "categoryName": "Dining",
  "recommendationType": "approaching_budget",
  "priority": "low",
  "periodStart": "2026-11-01",
  "periodEnd": "2026-11-30",
  "spent": "240.00",
  "budget": "300.00",
  "remainingBudget": "60.00",
  "message": "Dining is approaching its monthly budget. Review recent expenses and plan the remaining spending.",
  "evidence": [
    "Recorded spending: USD 240.00; category budget: USD 300.00.",
    "Remaining budget: USD 60.00.",
    "Spending is at least 80% and below 100% of the category budget.",
    "Budget period: 2026-11-01 through 2026-11-30 (America/Chicago); analyzed as of 2026-11-09T12:00:00-06:00."
  ]
}
```

## Daily spending goals (standalone Python modules)

Daily goals are separate from monthly recommendation generation. The frontend
already stores `Category.budget`, `Category.elasticity` and timezone-bearing
`Transaction.date` values; daily analysis accepts the same `BudgetSnapshot` shape.
Only categories marked `elastic` receive daily targets. A recurring flag alone
does not turn an elastic category into a fixed category.

`app.daily_spending_analysis.analyze_daily_snapshot()` reuses Step 1 validation,
monthly analysis and date parsing. It totals today's recorded net spending by
category in the user's explicit IANA timezone. Date-only entries are local dates;
timestamp offsets are converted to that timezone. Future entries are excluded,
including timestamps later today. Confirmed and unconfirmed recorded entries are
included, consistently with monthly analysis.

The advisory allowance is calculated from an opening-of-day balance:

```text
spent before today = current-month spending - today's net spending
opening remaining budget = monthly budget - spent before today
days including today = monthly daysRemaining + 1
daily allowance = max(0, opening remaining budget) / days including today
```

Allowances are floored to whole cents. With a USD 300 monthly budget, USD 100 spent
before November 11, and 20 calendar days including today, the allowance is USD 10.
Today's USD 8 purchase changes current monthly remaining budget to USD 192, but
the daily allowance stays USD 10. Days are calendar counts rather than elapsed
24-hour blocks, so DST and leap years are handled correctly. The last day always
has a denominator of one.

### Keeping targets stable

Ordinary same-day purchases and refunds never move the reconstructed opening
balance, even when calling without a previously saved plan. To freeze allowances
across same-day budget edits or backdated transaction corrections too, keep the
returned `DailyAllowancePlan` and pass it on subsequent calls:

```python
from datetime import datetime, timezone
from app.daily_spending_analysis import analyze_daily_snapshot, DailyAllowancePlan
from app.daily_recommendation_candidates import generate_daily_candidates

# snapshot is the same categories/transactions/goals dictionary accepted in Step 1.
daily = analyze_daily_snapshot(
    snapshot, timezone_name="America/Chicago", as_of=datetime.now(timezone.utc)
)
plan = daily.allowancePlan

# After updating snapshot with another purchase on the SAME local date:
updated = analyze_daily_snapshot(
    snapshot, timezone_name="America/Chicago", as_of=datetime.now(timezone.utc),
    allowance_plan=plan,
)
for candidate in generate_daily_candidates(updated):
    print(candidate.model_dump_json(indent=2))

# The plan can also round-trip through JSON for a future caller's storage layer.
saved_plan_json = plan.model_dump_json()
restored_plan = DailyAllowancePlan.model_validate_json(saved_plan_json)
```

No global cache or persistence is added here. Callers must keep plans scoped to
their user/day; preserving them across process restarts requires the future caller
to store that JSON. The function rejects a plan for a different local date,
timezone or month. Start the next day by omitting `allowance_plan` to build the new
plan. A category added after a frozen plan was created gets no implicit midday
target (`missing_target`); a caller can explicitly build a fresh plan if desired.
Current spending and monthly balances continue updating alongside the frozen
target. Evidence distinguishes the budget used to establish the allowance from
the current budget if it has subsequently changed.

### Daily conditions and edge cases

`generate_daily_candidates()` consumes `DailySpendingAnalysis` and returns separate
`DailyRecommendationCandidate` records. It does not invoke monthly candidate rules.

- Below 80% of a positive allowance: no candidate.
- At least 80% up to and including exactly 100%: `daily_allowance_approaching`, low
  priority. Exact equality stays in this review-threshold condition.
- Greater than 100%: `daily_allowance_exceeded`, high priority.
- Missing/zero monthly budgets and fixed categories have no usable daily allowance
  and produce no daily candidates. Negative budgets are rejected by Step 1.
- If the positive monthly budget was already exhausted before today, the advisory
  allowance is zero, never negative. Positive spending against zero creates an
  exceeded candidate without dividing by zero. Zero or negative net spending
  creates no candidate. Very small positive balances can also floor to a zero-cent
  daily allowance and use the same rule.
- Purchases that make the *current* monthly remaining budget negative do not change
  today's frozen allowance. Refunds reduce today's spending and can remove the
  current threshold condition; they do not raise today's frozen allowance. Refunds
  recorded before today legitimately affect the next opening balance.
- A known budget with a complete, empty recorded ledger can still yield an
  allowance; no multi-month history or spending forecast is needed. The caller
  must supply complete recorded month-to-date data. If completeness is unknown,
  pass `history_complete=False`: amounts can be displayed, but targets are marked
  `incomplete_history` and no daily candidates are produced. This flag is not bank
  verification or a claim that the app knows about unrecorded purchases.

Detection uses exact Decimal amounts, not rounded percentages. Candidate IDs use
the category ID, local date and daily recommendation type, encoded and SHA-256
hashed. Repeated generation within a condition preserves the ID; crossing into
the exceeded condition or moving to a new date changes it. Matching duplicate rows
collapse; conflicting rows for one ID fail clearly. Results sort by priority and
category ID. There is no persistence or notification delivery/dismissal logic.

Evidence includes today's spending, the allowance, opening remaining budget,
calendar-day denominator, baseline and current monthly budget, current monthly
remaining amount, local date/timezone, and the monthly period. Targets are advisory;
no budget adjustments are produced. Money stays Decimal in Python and serializes
as decimal strings, consistently with Step 1.

## Shared monthly and daily LLM recommendation service

`app.recommendation_service.LLMRecommendationService` handles both existing
candidate models in one async service and one provider request per batch. The
endpoint below invokes this service. The Expo Suggestions screen calls that
endpoint with a local request/allowance cache and publishes verified results to
the shared recommendation store. Eligible results appear in the existing
notification bell according to frontend preferences. All deterministic analysis
and candidate-generator modules are unchanged.

### Input and output

- Monthly `RecommendationCandidate` values contain category/month identity,
  spending, budget, remaining budget, condition, priority, a predefined message
  and evidence. They do not contain days remaining. Pass the matching
  `SpendingAnalysis` as `monthly_analysis` when the batch contains monthly items.
  The service checks that candidates match that analysis and that its calendar
  period/day count is consistent. It does not recalculate transaction totals.
- `DailyRecommendationCandidate` values already contain the local date/timezone,
  daily spending, advisory allowance, opening balance, monthly budget context and
  inclusive day count. They can be used on their own without monthly analysis.
  The service verifies finite amounts, period/day consistency, and the allowance
  condition before allowing generation.
- A batch accepts at most 20 unique candidates. Identical duplicate IDs collapse;
  conflicting duplicate IDs or invalid/stale financial context raise an input
  error before any provider call. Empty input returns an empty list.
- Each result is a Pydantic `RecommendationAdvice` with the original `id`, category,
  `scope`, recommendation type, priority and period; `title`, `summary`,
  `explanation`, `practicalSuggestion`; the exact original `evidence`; and an
  unchanged deep copy in `verifiedCandidate`. `daysRemaining` counts days after
  today. Monetary values retain their Decimal precision in that copied candidate.
- `source` is `llm` or `fallback`; `fallbackReason` records a safe reason without
  exposing credentials or provider error bodies. No budget-change action is
  returned or applied, and the frontend `Recommendation` interface is not changed.

### How wording stays grounded

The LLM's role is deliberately bounded: it selects among approved, concise wording
templates for the candidate's title, summary, explanation and practical suggestion.
The strict JSON schema binds each candidate ID to its own allowed choices. Pydantic
validates the response, and the service independently checks exact template
membership before using an item. Only Python fills placeholders with the verified
category name, amounts, period context and day counts. The model cannot author
amounts, evidence, thresholds, spending-pattern claims, or budget adjustments.

This trades free-form prose for guaranteed grounding. Personalization comes from
the verified category, financial situation and daily/monthly context, with the
model choosing relevant phrasing. Category names are treated as labels, never
instructions. No purchase descriptions or raw transaction lists are sent; the
provider receives candidate records and day counts only. Original candidate IDs,
types, priorities, evidence and financial values are never replaced by model output.

For missing credentials, network errors, rate limits, rejected credentials,
timeouts, refusals, incomplete output or malformed JSON, the service returns
deterministic fallback advice for every affected candidate. The fallback uses
approved context templates and the candidate's existing predefined message as its
practical suggestion. The original metadata/evidence remains intact. An invalid
wording choice falls back for that item; invalid batch identity/schema falls back
for the entire batch. Bad caller-supplied financial data is rejected rather than
turned into fallback advice. Candidate order is preserved, even if the provider
returns items in a different order.

The endpoint reuses `app/llm.py` and the shared Ollama configuration, with
recommendation-specific bounded schemas and validated wording. Its transport uses
existing `httpx` and defaults to local Ollama's `/api/chat` with
[schema-constrained structured output](https://docs.ollama.com/capabilities/structured-outputs),
nonstreaming responses, and temperature zero. Both providers use the same schema,
validation, rendering, and fallback code. OpenAI's Responses API remains an optional
provider. No OpenAI credential is sent to Ollama, and a failed Ollama request does
not silently switch to OpenAI. The configurable overall deadline defaults to 120
seconds to allow local model loading/generation. There are no automatic retries
or new dependencies. An optional injected `httpx.AsyncClient` supports testing and
caller connection reuse; the service does not close a caller-owned client.

### Configuration and local use

Install [Ollama](https://ollama.com/download) and download a local model. The example
model is a default, not a requirement: use your teammate's exact installed model
name to keep your setups consistent. You can inspect installed names with
`ollama list`.

```powershell
ollama pull llama3.2:3b
ollama list
```

Keep the Ollama application running. If its server is not already running, use
`ollama serve` in another terminal. The existing backend `Settings` in
`app/main.py` supports these server-side values. Create or edit `backend/.env`
without replacing any existing classification settings:

```dotenv
RECOMMENDATION_PROVIDER=ollama
RECOMMENDATION_MODEL=llama3.2:3b
OLLAMA_BASE_URL=http://localhost:11434
RECOMMENDATION_TIMEOUT_SECONDS=120
```

By default, recommendations inherit `OLLAMA_MODEL` (default `qwen2.5:1.5b`) and
`OLLAMA_TIMEOUT_SECONDS` (default 120, capped at 600 for recommendations). The
optional `RECOMMENDATION_MODEL` and `RECOMMENDATION_TIMEOUT_SECONDS` shown above
override those values; set `OLLAMA_MODEL=llama3.2:3b` too if other backend features
should use that same model. No API key is needed for the local Ollama server.
`OLLAMA_BASE_URL` is the server root, without `/api/chat` or `/v1`. This integration
targets downloaded local models; Ollama cloud structured output is not supported.
Larger models need more memory and may take longer to respond. A stopped server,
missing model, timeout, or invalid response yields deterministic fallback advice.
To exercise fallback without a running provider, stop Ollama before running the
example below. Changing an OpenAI-configured `.env` requires replacing the model
name as well as choosing `ollama`; leaving an OpenAI name will not download it.

To explicitly use OpenAI instead:

```dotenv
RECOMMENDATION_PROVIDER=openai
OPENAI_API_KEY=<your OpenAI API key>
RECOMMENDATION_MODEL=gpt-5.4-mini
```

In OpenAI mode, leave the key empty for fallback with no network call.
This example model supports [Responses and structured output](https://developers.openai.com/api/docs/models/gpt-5.4-mini).
Use a model available to your API project with those capabilities. No API keys
belong in `EXPO_PUBLIC_*` variables or frontend files. Classification continues
using its independent `TYPESAFE_API_KEY`; no classification behavior is changed.

Use the existing virtual environment, installing dependencies only if needed:

```powershell
python -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -e ./backend
```

Run both scopes locally without starting FastAPI. For example, run this Python
code with the backend environment from the repository root:

```python
import asyncio
from datetime import datetime, timezone
from app.main import settings
from app.spending_analysis import analyze_snapshot
from app.daily_spending_analysis import analyze_daily_snapshot
from app.recommendation_candidates import generate_candidates
from app.daily_recommendation_candidates import generate_daily_candidates
from app.recommendation_service import LLMRecommendationService

snapshot = {
    "categories": [{"id": "dining", "name": "Dining", "emoji": "", "budget": 300,
                    "elasticity": "elastic", "recurring": False}],
    "transactions": [
        {"id": "prior", "description": "Prior spending", "amount": 100, "categoryId": "dining",
         "date": "2026-11-10", "confidence": 1, "confirmed": True},
        {"id": "today", "description": "Today's spending", "amount": 140, "categoryId": "dining",
         "date": "2026-11-11", "confidence": 1, "confirmed": True},
    ],
    "goals": [],
}
# A fixed instant makes this demonstration repeatable; use current UTC time for real data.
as_of = datetime(2026, 11, 11, 18, tzinfo=timezone.utc)
monthly = analyze_snapshot(snapshot, timezone_name="America/Chicago", as_of=as_of)
daily = analyze_daily_snapshot(snapshot, timezone_name="America/Chicago", as_of=as_of)
candidates = generate_candidates(monthly) + generate_daily_candidates(daily)

async def main():
    service = LLMRecommendationService(settings)
    advice = await service.generate(candidates, monthly_analysis=monthly)
    for item in advice:
        print(item.model_dump_json(indent=2))

asyncio.run(main())
```

This supplies a monthly approaching-budget candidate (USD 240 of USD 300 with 19
days after today) and a daily exceeded-allowance candidate (USD 140 today against
a USD 10 advisory target). Both use the same service. Result IDs and evidence
match their original candidates. Inspect `source`/`fallbackReason` to distinguish
live wording selection from fallback output.

## POST /api/recommendations

This on-demand endpoint validates a frontend-shaped snapshot and IANA timezone,
runs monthly and daily analysis at one server UTC instant, generates both kinds
of candidates, and calls the existing shared recommendation service. Calls with
more than 20 candidates are split into sequential service batches without dropping
results. It uses the existing provider settings above. No budgets, transactions,
recommendations, or allowance plans are stored or changed by the endpoint.

Request fields:

- `snapshot`: existing `categories`, `transactions`, and optional `goals` shapes;
  monthly budgets live on categories. Numeric financial inputs must be JSON
  numbers, not strings. Goals are validated but do not introduce new goal rules.
- `timezone`: required IANA name such as `America/Chicago`.
- `dailyAllowancePlan`: optional previous response plan, copied unchanged. Omit
  it for the first request on a local date. The caller must retain and resend it
  on subsequent requests that day to freeze allowances across budget/backdated
  history edits, in addition to same-day purchases. This endpoint adds no storage.
- `historyComplete`: optional boolean, default `true`. Set `false` when history
  is incomplete to suppress daily advice. Monthly rules remain unchanged.

The response contains `asOf`, `timezone`, `recommendations`, and
`dailyAllowancePlan`. Each recommendation uses the existing `RecommendationAdvice`
model: stable candidate `id`, `scope: 'daily' | 'monthly'`, type, priority, period,
title, summary, explanation, practical suggestion, original evidence, verified
candidate financial data, and `source`/`fallbackReason`. Decimal amounts serialize
as strings to preserve precision. Reuse the plan exactly as returned, including
its decimal strings; the HTTP boundary parses it into the existing strict model.

Invalid snapshots, timezone names, or inconsistent plans return **422**. A plan
for another local date, timezone, or period is rejected instead of silently
resetting targets; omit it to begin a new day's plan. No qualifying candidates
returns **200** with an empty recommendations array and a plan, without calling
the provider. Provider timeouts, unavailable/missing local models, rejected or
missing OpenAI credentials, rate limits, and invalid wording preserve the
service's deterministic fallback behavior with **200**, not an HTTP error.
Inspect `source` and `fallbackReason`; provider error bodies/keys are not returned.

### Try it in FastAPI /docs

From the repository root in PowerShell:

```powershell
backend/.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

1. Keep local Ollama running with the configured model installed, then open
   `http://127.0.0.1:8000/docs`.
2. Expand **POST /api/recommendations**, choose **Try it out**, and use the example
   below. Set the transaction date to **today in the specified timezone**; the
   endpoint always analyzes the server's current month/local day.
3. Choose **Execute**. With this example on 2026-11-12, monthly spending is USD
   240 of USD 300, and today's allowance is USD 15.78 (300 / 19 days, floored).
   Both scopes should be returned. `source: 'llm'` means provider wording passed
   validation; `fallback` means deterministic advice was used.
4. Copy the response's complete `dailyAllowancePlan` into the next request as a
   top-level field. Change today's spending and execute again. Spending/evidence
   updates, but the plan stays unchanged. Same-condition IDs stay stable.
5. Stop Ollama and execute again to check fallback. Submit an invalid timezone
   to check 422 validation. These requests do not change app data or budgets.

```json
{
  "snapshot": {
    "categories": [
      {"id": "dining", "name": "Dining", "emoji": "", "budget": 300, "elasticity": "elastic", "recurring": false}
    ],
    "transactions": [
      {"id": "demo", "description": "Sample dining spending", "amount": 240, "categoryId": "dining", "date": "2026-11-12", "confidence": 1, "confirmed": true}
    ],
    "goals": []
  },
  "timezone": "America/Chicago",
  "historyComplete": true
}
```

## Monthly category review

Step 1 is a manually callable data snapshot function in
[`app/category_review`](app/category_review/README.md). It filters a completed
month and calculates spending summaries without model calls or frontend changes.
The usage guide includes a Python example using the saved frontend transaction fields.

Step 2 adds `get_purchases_by_category()` and async `propose_other_categories()`
for structured Ollama candidates from Other. See the same guide for manual calls,
input limits, and response validation. Nothing is automatically applied.

Step 3 adds `evaluate_category_structure()` to draft monthly add/split/merge
proposals using the snapshot and Other candidates. Structural validation is included in step 3;
user review and application remain later steps. See the category-review guide for invocation.

The demo monthly-report screen calls `POST /api/category-review/report` to run
the full review and displays spending bars and highlighted draft changes. See
[the report flow](app/category_review/README.md#demo-report-screen) for caching,
timeouts, and payload details. Restart FastAPI to register the new endpoint.
