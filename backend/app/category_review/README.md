# Monthly category review

`build_monthly_snapshot()` (step 1) prepares data only. There are no routes, frontend
changes, Ollama/Jev calls, recommendations, or writes to application storage.
Transactions must be supplied explicitly: Python cannot read the phone/browser's
AsyncStorage. A later integration will pass those entries to the backend.

## Manual use

From `backend/`, run `.venv/bin/python` and call:

```python
import json
from app.category import CategoryStore
from app.main import settings
from app.category_review import build_monthly_snapshot

categories = CategoryStore(settings.categories_db_path).read().categories
snapshot = build_monthly_snapshot(
    month="2026-10",
    timezone_name="America/Chicago",
    categories=categories,
    transactions=[
        {
            "id": "snapshot-demo-1",
            "description": "Starbucks latte",
            "amount": 5.40,
            "categoryId": "dining",
            "date": "2026-10-08T09:00:00-05:00",
            "confirmed": True,
            "confidence": 1,
        },
        {
            "id": "snapshot-demo-2",
            "description": "  STARBUCKS   latte ",
            "amount": 6.20,
            "categoryId": "dining",
            "date": "2026-10-10T09:00:00-05:00",
            "confirmed": True,
            "confidence": 1,
        },
    ],
)
print(json.dumps(snapshot, indent=2, ensure_ascii=False))
```

This example totals 1,160 cents, groups the two descriptions, and retains both
purchase IDs. It assumes the starter `dining` ID exists in the supplied categories.
The input uses exactly the saved frontend transaction fields: `id`, `description`,
`amount`, `categoryId`, `date`, `confidence`, and `confirmed`. All are required.
Demo and manually entered purchases are processed identically; there is no source
field or demo-specific filter. Confidence does not substitute for confirmation.

For `demo/purchases.json`, choose entries, convert `amountCents` into a dollar
amount, assign dates in the chosen completed month, and supply category IDs and
confidence and confirmation explicitly. Pool rows are not accepted transactions: expected labels
must not be confused with actual Jev results. A sampler/importer is not part of
this step. See `demo/README.md` for coherent monthly scenario selection.

## Output and rules

- A completed calendar month in the supplied IANA timezone (Chicago by default).
  Offset-aware timestamps are required; UTC timestamps are assigned to the correct
  local month. The next month's first instant is excluded. Optional timezone-aware
  `as_of` makes manual historical demonstrations repeatable.
- Confirmed purchases in the chosen month are included, whether demo or manual.
- Exclusion counts use one reason per entry: unconfirmed first, then outside the month. All supplied records must validate, including excluded ones.
- Integer-cent totals, counts, active days, purchase IDs, and grouped descriptions
  for every supplied category, including categories with no spending.
- Grouping only folds case and whitespace. It does not invent merchant identities
  or combine semantically different descriptions.
- Budget comparisons use the **supplied current plan**, explicitly labeled
  `current_plan_not_historical`. Historical monthly budgets aren't stored yet.
  Positive `differenceFromBudgetCents` means over budget; negative means below.
  A zero budget yields `no_budget` and a null percentage rather than dividing by zero.
- Empty data returns `hasData=False` and zero spending. Absence of logged purchases
  is not proof the user spent nothing; this snapshot makes no behavioral judgment.
- Duplicate transaction IDs, invalid amounts, unknown categories on included entries,
  or current/future review months raise validation errors. Amounts must be positive,
  finite USD values with no fractions of a cent; refunds are not supported yet.
- Full included purchase evidence remains available for later model stages. This is
  not yet an LLM-ready bounded prompt: later stages must select/limit evidence.

Stable inputs and the same completed month produce stable output. The function
returns a plain JSON-serializable dictionary and does not mutate its inputs.

## Step 2: propose new candidates from Other

`get_purchases_by_category(purchases, category_id)` filters by stable ID and returns
copies. Pass `snapshot["purchases"]` to reuse the month/confirmation filtering from
step 1; passing raw frontend transactions only filters category, not month/status.

`propose_other_categories()` is async and uses the shared Ollama client. It returns
only a Pydantic `CategoryCandidates` object with a `proposedCategories` array. Each
candidate has `name`, `description` (scope), and supporting `transactionIds`.
It neither replaces nor saves the category list. Jev is unchanged.

After creating `snapshot` with step 1:

```python
import asyncio
from app.main import app
from app.category_review import get_purchases_by_category, propose_other_categories

other_purchases = get_purchases_by_category(snapshot["purchases"], "other")
print(other_purchases)

async def review():
    current_categories = app.state.categories.read().categories
    result = await propose_other_categories(
        snapshot=snapshot,
        categories=current_categories,
        llm=app.state.llm,
    )
    print(result.model_dump_json(indent=2))

asyncio.run(review())
```

An illustrative result (not a guaranteed model output):

```json
{
  "proposedCategories": [
    {
      "name": "Pet Care",
      "description": "Pet food, supplies, grooming, and veterinary expenses.",
      "transactionIds": ["pet-1", "pet-2"]
    }
  ]
}
```

- All existing category IDs/names accompany Other purchases so the prompt can avoid
  proposing categories that already exist. Budget math stays outside the model.
- Zero or one purchase returns `{"proposedCategories": []}` without a model call.
  Two distinct supporting purchase IDs are required per candidate. This is an MVP
  evidence minimum, not proof of a lasting habit.
- Up to two candidates are returned. Exact duplicate category names (case/whitespace
  normalized), generic catch-all names such as Miscellaneous, invented IDs, repeated IDs, and evidence shared between candidates
  are rejected with `GenerationError`; invalid output is not silently saved/dropped.
  Semantic overlap, vague descriptions, and one-off patterns are addressed by the
  prompt and still require human/later-stage review. Schema validation isn't a
  guarantee that a candidate is useful.
- The catch-all ID defaults to `other`. Override `other_category_id` if needed;
  display-name changes do not require it. A missing catch-all ID raises `ValueError`.
- Input limits: 80 Other purchases and 12,000 UTF-8 bytes of serialized model data.
  Larger inputs raise `ValueError` before inference. There is no silent sampling,
  truncation, batching, retry, or model fallback. The byte bound is a conservative
  MVP guard, not exact token counting; keep the default 8,192-token model context
  or review the input limits if changing it.
- Model unavailability, timeouts, and malformed output use the shared client's
  `GenerationError`. Exceptions remain visible to manual callers. Future UI/routes
  can add retry controls.
- The snapshot is supplied by the caller and should come from step 1. It is not
  rebuilt or checked against live transaction storage here. Fetch the current
  shared categories at call time; nothing is applied if those change later.
- No API endpoint, frontend change, persistence, or monthly scheduling is added.

### Inspecting rejected candidates

If JSON satisfies the schema but fails category/evidence checks,
`CandidateValidationError` now names each failing proposal and its reason.
It remains a `GenerationError`, so existing callers still catch it. To inspect
exactly what the model proposed, catch it before the broader error:

```python
from app.category_review import CandidateValidationError
from app.llm import GenerationError

try:
    result = await propose_other_categories(
        snapshot=snapshot, categories=current_categories, llm=app.state.llm,
    )
    print(result.model_dump_json(indent=2))
except CandidateValidationError as error:
    print(error)
    print("Rejected model output (not approved):")
    print(error.rejected_candidates.model_dump_json(indent=2))
except GenerationError as error:
    print(error)
```

This snippet belongs inside your async function. Rejected output is available only
on the exception; it is not automatically logged, returned as valid, or persisted.
Transport failures and JSON/schema failures still use the shared `GenerationError`.

## Step 3: evaluate the monthly structure

`evaluate_category_structure()` reuses the monthly snapshot, shared Ollama client,
and purchase selection helper. It returns **draft actions**, not a replacement
category list. No frontend, API, scheduling, storage, budget allocation, historical
reclassification, or automatic application is added.

From `backend/`, use this inside a script after creating `snapshot` as in step 1:

```python
import asyncio
from app.main import app
from app.category_review import (
    propose_other_categories,
    evaluate_category_structure,
    EvaluationValidationError,
)
from app.llm import GenerationError

async def review_month():
    categories = app.state.categories.read().categories
    candidates = await propose_other_categories(
        snapshot=snapshot, categories=categories, llm=app.state.llm,
    )
    try:
        result = await evaluate_category_structure(
            snapshot=snapshot,
            categories=categories,
            other_candidates=candidates,
            llm=app.state.llm,
        )
        print(result.model_dump_json(indent=2))
    except EvaluationValidationError as error:
        print(error)
        print(error.rejected_evaluation.model_dump_json(indent=2))
    except GenerationError as error:
        print(error)

asyncio.run(review_month())
```

If step 2 fails, inspect that failure using its example above. Step 3 does not
silently reuse rejected candidates. For an independent manual run, explicitly pass
`other_candidates={"proposedCategories": []}` (or omit it) to evaluate the existing
structure without stage-2 candidates. You may pass a previously returned
`CategoryCandidates` object or its dictionary representation.

### Draft output contract

```json
{
  "proposals": [
    {
      "action": "split",
      "sourceCategoryIds": ["dining"],
      "proposedCategories": [
        {"name": "Restaurants & Takeout", "description": "Prepared restaurant meals."},
        {"name": "Coffee Shops", "description": "Drinks and snacks purchased at coffee shops."}
      ],
      "reason": "Repeated coffee purchases form a distinct spending area to manage separately.",
      "transactionIds": ["purchase-1", "purchase-2"]
    }
  ]
}
```

The example is illustrative, not an actual model result. No change is represented
by `{"proposals": []}`; an empty purchase snapshot skips inference entirely.

- **add:** one source (Other) and one proposed category. Other remains; net +1.
- **split:** one source and two or three replacement categories; net +1 or +2.
  Include the remaining original spending scope among the replacements.
- **merge:** two or three sources and one replacement category; net -1 or -2.
  Supporting purchases may come only from nonempty sources. The new definition
  must cover all sources, including those without purchases.

`transactionIds` are evidence for the recommendation, not a complete transaction
assignment or instructions to rewrite history. Names/definitions carry no new
persistent IDs or proposed budget allocations.

### Inputs, checks, and limits

The model receives compact spending summaries for every category, all included
purchase descriptions/IDs/amounts/dates, and the Other candidates as **unapproved
suggestions**. It can accept, refine, or ignore candidates. No summary groups are
duplicated alongside the individual purchase evidence.

Current category IDs, names, budgets, and fixed/recurring flags must match the
snapshot. If the plan changed, rebuild the snapshot explicitly. Spending counts
and totals must match the supplied purchase evidence. This function expects the
snapshot from step 1; it doesn't independently recover or certify frontend data.
Only candidates citing this snapshot's Other purchases are accepted as input.

As with step 2, input is bounded to 80 purchases and 12,000 UTF-8 bytes of model
data. Oversized input raises `ValueError`; no purchases are silently sampled or
omitted. This limit applies to the whole monthly review, not just Other. Batching
and exact model token counting are deferred. Use the configured 8K context; changing
context size requires revisiting these guards.

This step checks response shape, at most two actions, action cardinality, real
source/evidence IDs, evidence belonging to the cited sources, and nonblank text.
`EvaluationValidationError` exposes structural/reference failures plus `rejected_evaluation`;
shared `GenerationError` covers transport, JSON/schema, and shape failures.
Nothing is logged or persisted automatically.

Structural validation is part of step 3, not a separate step 4. It also enforces:

- Combined net category-count change within ±2 and final count within 1–255.
- No overlapping source categories across split/merge actions. Two additions from
  Other are allowed when their names and supporting purchase IDs are distinct.
- No purchase evidence reused across proposals.
- Additions originate from Other; Other cannot be split or merged away.
- Category names are unique after case/whitespace normalization, both within and
  across proposals and against categories that remain. A replacement may retain
  the name of a removed source (e.g. Eating Out plus Coffee Shops after a split).
- Known generic catch-all names, including Miscellaneous and One-off Purchases,
  are rejected. This is a small explicit list, not semantic synonym detection.

Any violation rejects the entire draft with detailed issues and preserves the
rejected output on the exception for inspection. Proposals aren't silently dropped,
renamed, or merged. No changes are applied to persistent state.

Reasoning, semantic overlap, whether names cover their evidence, and whether a
change protects useful distinctions or fixed obligations still require review.
These are prompt instructions, not facts established by structural validation.

Only one completed month's evidence is available. The prompt prohibits multi-month
trend claims, treating low spending as sufficient reason to merge, and treating
overspending as sufficient reason to split. Budget comparisons are against the
supplied current plan, as explicitly labeled by step 1.

## Demo report screen

Daily Purchases has a small **View demo report** action next to DEMO. This is a
manual demo entry point, not production scheduling. It reviews the previous local
calendar month, automatically on entry when the matching report is not cached.
DEMO supplies a completed previous month as well as current-month purchases.

`POST /api/category-review/report` accepts `{ month, timezone, categoryRevision,
transactions }`. The frontend sends only last month's entries. The backend reads
its authoritative category list, checks the revision before and after generation,
builds the snapshot, runs Other candidates, then runs the structural evaluation.
Any stage failure is surfaced; rejected suggestions are never shown as a successful
report. Successful output includes the snapshot, proposals, model name, generation
time, revision, and deterministic before/after category counts. No database writes
or category updates occur. The request allows up to 500 entries for validation;
the stricter model payload limits of each stage still apply.

The screen has three tabs: Overview for total spending and purchase count,
Spending for category budgets and bars, and Suggestions for proposed changes.
The tab bar stays visible while scrolling; changing tabs resets scroll to the top
without regenerating the report. Loading, errors and retry controls appear in
Suggestions; totals and category spending remain independently available.

The screen shows total confirmed spending and horizontal bars on a shared
dollar scale. Each row labels spending and its monthly budget, marks the budget
with a vertical line, and shows the amount over/under budget. Bars are green within
budget, muted red over budget, and neutral when no budget is set. Budget amounts
come from the current saved category plan (initially seeded starter amounts), not
model generation or historical allocations. A separate amber badge highlights
categories affected by a proposal. Proposal cards show what stays/is replaced and the new names/definitions,
with expandable supporting purchases. Suggestions can now be individually accepted or rejected before applying the resulting plan.
Model explanations remain fallible and are explicitly presented as suggestions.

The latest successful report is cached in the existing AsyncStorage app state.
Its key includes API endpoint, month/timezone, selected transactions and current
category data/revision. A changed input (including refreshed DEMO data) triggers a
new review. Concurrent identical screen requests share one in-flight promise.
Leaving the screen ignores its result; the server operation may continue until
completion/timeout. There is no report history UI or manual generate button.
A failed regeneration leaves the earlier cache untouched, but does not display it
as a current report. Reset app clears the cache with other local records.

The category service URL supplies the host for `/api/category-review/report`, so
no new environment variable is needed. Report requests have a 260-second client
deadline for two sequential generation calls (normally up to 120 seconds each).
Existing classification requests retain their 15-second deadline. The deployment
proxy must allow these longer requests; timeouts are shown with a retry action.
Loading text explains that purchase details go to the backend for local analysis.
No new frontend libraries or tests are added.

### Report generation diagnostics and independent spending summary

The screen calculates total and per-category spending directly from the same
confirmed, previous-month transactions while proposals load. The chart remains
visible on model/network errors. This preview is not cached as a successful model
report; failure is never represented as “no category changes suggested”. Successful
reports use the backend snapshot and highlight affected categories as before.

Backend errors now identify the stage (monthly snapshot, Other category analysis,
or category structure evaluation). Structured-response errors include validation
field paths and messages, without automatically logging the model output or purchase
contents. Python callers can inspect `StructuredGenerationError.raw_response` and
`.issues` explicitly when debugging. The normal HTTP error returns the diagnostic
message only, not raw model output.

Structural actions use separate JSON schemas during generation: an add has one
source and one target, a split has one source and two or three targets, and a
merge has two or three sources and one target. Allowed source IDs are constrained
to the current categories; Other is only available for additions. These rules
are still checked after generation along with evidence, conflicts and category
count limits. Schema-valid output still requires judgment about its usefulness.
To reduce context and output size, the structural evaluator sends short temporary
purchase references and omits per-purchase timestamps (monthly totals and active
days remain). It restores the original IDs before validation and returning the
report; unknown references are rejected. Saved purchases are never changed.


### Accepting a monthly review

The Suggestions tab provides explicit accept/reject decisions, stacked before/after
lists, editable dollar budgets, and a final Apply changes action. All proposals
must receive a decision first. Accepting a card only changes the local preview.
Changing a decision resets budget edits, as stated in the screen. Merges sum source
budgets; splits divide evenly; all additions share Other's original budget with
Other in one allocation. Integer cents distribute leftover pennies deterministically.
Users can change the combined total; the difference is displayed before applying.
Draft decisions are screen-local until applied.

POST /api/categories/apply-review accepts revision, categories, effectiveMonth and
timezone. It applies only to the current calendar month in that timezone. SQLite
atomically stores before/after category plans, advances the revision and records
one applied review per month. Stale revisions and repeat applications return 409.
Ordinary PUT still cannot delete category IDs. GET also returns archivedCategories
and appliedMonth; archived categories are for historical lookup, never new-entry
choices or Jev classification. Existing purchases are not reassigned.

Previous-month report snapshots use the saved pre-change plan. Purchases recorded
under retired categories in the effective month remain in report spending, with
zero allocation under that month's new plan; they are excluded from structural
suggestions because their categories have already been retired. The latest saved
report remains viewable after applying without generating it again. History UI,
undo, and scheduling future changes are not included. These are shared global
plans, retaining the prototype's existing account-free storage model. Stored plan
history starts with the first applied review; earlier budget edits cannot be
reconstructed retroactively.
