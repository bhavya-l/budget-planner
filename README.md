# Budget Visualizer

Team Turtle (CSCE 634): Ethan Ghoreishi, Bhavya Lamba, Justin Liu

An Expo React Native budget planner with a FastAPI backend, daily/monthly spending
recommendations, in-app notifications, and a What-if planner. Financial amounts
and recommendation conditions are calculated in Python; Ollama selects validated
advice wording. Provider failures return deterministic fallback advice.

**Start with the web app on your own computer.** The frontend and backend need
separate running processes. Ollama must also be running for model-generated
wording. You can enter transactions manually without classification credentials.

- [First-time setup](#first-time-setup)
- [Start the app each day](#start-the-app-each-day)
- [Check the complete workflow](#check-the-complete-workflow)
- [Run on a physical phone](#run-on-a-physical-phone)
- [Optional purchase classification and HTTPS tunnel](#optional-purchase-classification-and-https-tunnel)
- [Troubleshooting](#troubleshooting)
- [Storage and expected behavior](#storage-and-expected-behavior)
- [Verification commands](#verification-commands)

## First-time setup

Run commands from the **repository root**, the folder containing `package.json`
and `backend/`. Use the same feature branch/commit as the rest of the group.
Install frontend and backend dependencies separately.

### 1. Install the prerequisites

| Tool | Requirement |
| --- | --- |
| Node.js and npm | Node 24.x, version 24.3 or newer within that major; this project has been verified on Node 24. |
| Python | Python 3.11 or newer. |
| Ollama | Install the local application/CLI on the computer running FastAPI. |
| Browser | Use the Expo web app first; native-device setup is below. |

Check your installations:

```powershell
node --version
npm.cmd --version
py -3 --version
ollama --version
```

On macOS/Linux, use `npm --version` and `python3 --version` instead of the
Windows-specific commands. `npm.cmd` avoids PowerShell's `npm.ps1` execution-policy
error; no execution-policy change is needed.

### 2. Install project dependencies

Windows PowerShell:

```powershell
npm.cmd ci
py -3 -m venv backend/.venv
.\backend\.venv\Scripts\python.exe -m pip install -e ./backend
```

macOS/Linux:

```bash
npm ci
python3 -m venv backend/.venv
./backend/.venv/bin/python -m pip install -e ./backend
```

`npm ci` uses the committed lockfile. If it reports a package/lockfile mismatch,
check that your checkout is complete and ask the team to reconcile the files;
do not delete the lockfile or upgrade dependencies just to get past the error.

The commands below use the virtual environment's Python directly, so activating
it is optional. Do not copy another teammate's `.venv` or `node_modules` folder.

### 3. Create your two local environment files

These files are ignored by Git, so each teammate creates them locally. Preserve
existing files and private keys. These commands copy only when a file is absent.

Windows PowerShell:

```powershell
if (-not (Test-Path -LiteralPath '.env.local')) { Copy-Item .env.example .env.local }
if (-not (Test-Path -LiteralPath 'backend/.env')) { Copy-Item backend/.env.example backend/.env }
```

macOS/Linux:

```bash
cp -n .env.example .env.local
cp -n backend/.env.example backend/.env
```

Edit **`.env.local` at the repository root** for browser development:

```dotenv
EXPO_PUBLIC_CATEGORIES_URL=http://127.0.0.1:8000/api/categories
EXPO_PUBLIC_RECOMMENDATIONS_URL=http://127.0.0.1:8000/api/recommendations
EXPO_PUBLIC_RECOMMENDATIONS_TIMEOUT_MS=
EXPO_PUBLIC_CLASSIFICATION_URL=
```

Leave classification blank for the simplest setup; choose categories manually.
The blank recommendation timeout uses an adaptive deadline of at least 180
seconds, capped at 600 seconds. Do not set it to a short value for local Ollama.

Edit **`backend/.env`**. Replace matching settings rather than adding duplicate
lines. This example uses the model verified with the recommendation flow:

```dotenv
CORS_ORIGINS=["http://localhost:8081","http://127.0.0.1:8081"]
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=llama3.2:3b
OLLAMA_TIMEOUT_SECONDS=120
RECOMMENDATION_PROVIDER=ollama
TYPESAFE_API_KEY=
```

The backend template starts with `qwen2.5:1.5b`; replace that model setting if
following the `llama3.2:3b` example. Either setup must use an installed model with
the exact same name. Recommendations inherit `OLLAMA_MODEL` and the shared timeout
unless `RECOMMENDATION_MODEL` / `RECOMMENDATION_TIMEOUT_SECONDS` explicitly override
them. Remove an old override or update it to match your intended setup.

Local Ollama needs no OpenAI API key. `TYPESAFE_API_KEY` is only for optional Jev
purchase classification. Provider keys belong in `backend/.env`, never in
`EXPO_PUBLIC_*` variables. See [backend configuration](backend/README.md) for
advanced provider options.

### 4. Download and start your Ollama model

```powershell
ollama pull llama3.2:3b
ollama list
```

Keep the Ollama desktop application running. If its server is not already running,
start it in another terminal:

```powershell
ollama serve
```

If port 11434 is already in use, Ollama may already be running; do not start a
second server. Ollama runs on the **backend computer**, not on your phone.

## Start the app each day

Open two terminals at the repository root. Keep both running while using the app.
If you use `ollama serve` instead of its desktop application, keep that third
terminal running too.

### Terminal 1: FastAPI

Windows PowerShell:

```powershell
.\backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

macOS/Linux:

```bash
./backend/.venv/bin/python -m uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

Before opening Expo, check these browser addresses:

- [API documentation](http://127.0.0.1:8000/docs): should list categories,
  classification, and `POST /api/recommendations`.
- [Categories](http://127.0.0.1:8000/api/categories): should return JSON containing
  `revision` and `categories`. The database is initialized on first access.

### Terminal 2: Expo

Windows PowerShell:

```powershell
npm.cmd start -- --clear --port 8081
```

macOS/Linux:

```bash
npm start -- --clear --port 8081
```

Press **w**, then use [http://localhost:8081](http://localhost:8081). Finish the
income/goal setup on first launch. Shared category names and budgets load
automatically, without an import-choice screen.

Use the npm startup commands so the optional tunnel synchronization hook runs.
With the local URLs above, its message about keeping custom API configuration is
normal; ngrok is not needed for this browser setup.

After changing `.env.local`, stop and restart Expo with `--clear`; a browser
refresh alone does not reliably reload environment variables. Restart FastAPI
after changing `backend/.env`. If port 8081 is occupied, stop the old Expo process
or explicitly allow the alternative browser origin in `CORS_ORIGINS`.

## Check the complete workflow

1. Add an entry using **Amount**, **Name**, and an existing **Category**, then select
   **Save entry**. Entries use the current date/time. Classification is optional.
2. Open Home or Suggestions. A missing or changed financial snapshot starts one
   recommendation request automatically; there is no Generate button. Initial
   model loading can take a while. Unchanged data reuses the cached result.
3. Check **Daily Goals** and **Monthly Insights**. Monthly recommendations begin at
   80% of a positive category budget. Daily recommendations begin at 80% of the
   suggested daily amount. Fixed categories do not receive daily goals. Empty
   states are expected when no condition qualifies.
4. Add today's spending in a second eligible flexible category to exercise the
   home carousel. Multiple open daily suggestions show arrows and a counter.
5. Open a suggestion to see its amounts, explanation, practical suggestion, and
   expandable calculation details. In browser Network tools, inspect the response
   to `/api/recommendations`: `source: "llm"` confirms validated model wording;
   `source: "fallback"` includes a safe `fallbackReason`.
6. Open the bell's **Daily Goals** and **Monthly Budget** tabs. Opening an alert
   marks it read and navigates to its recommendation or category. Dismissing a
   notification leaves the recommendation available in Suggestions.
7. Open notification preferences. Disabling **New suggestions**, **Daily goal
   alerts**, or **Monthly budget alerts** affects notifications, not the advice
   itself. The adjustable **Alert threshold** controls monthly category-limit
   alerts; backend recommendation thresholds currently remain fixed at 80%.
8. Open **What-if**, optionally set temporary **Increase**, **Reduce**, or
   **Protect** category preferences, then select **Generate plans**. Fixed
   categories are read-only. A five-step wizard guides Preferences → Choose →
   Compare → Customize → Review and follow. Open one category accordion at a
   time; **Reset to default** removes its temporary override. Preferences and
   customization can be skipped. Bottom navigation stays visible, and Back
   preserves inputs and per-plan drafts without generating again. Compare the
   returned alternatives and expand their allocations, evidence, and tradeoffs.
   **Customize this plan** creates an
   independent editable draft. Adjust one flexible category at a time using its
   slider or dollar field; fixed/protected allocations stay read-only. Draft
   locks and manual edits are preserved during explicit **Rebalance remaining
   categories**, under **Rebalance or reset draft**. Totals pause on invalid inputs.
   Reset returns to the proposal. **Review draft** or **Skip customization · Review
   proposal** opens the final review; **Follow this plan** saves all category
   budgets together from that review.
   Shortfalls/deficits require acknowledgment. Budgets are shared with other
   clients using the backend. Original setup, income, savings target, setup
   preferences, entries, and personal goals are preserved. Failed/uncertain saves
   keep the review/draft; **Check saved plan** reads the backend without resaving.
   A confirmed server save with a local-cache failure offers a local-only retry.
   Changed saved inputs retain an outdated, non-applicable preview until you
   explicitly refresh/start over. Generation and editing use the
   backend host from `EXPO_PUBLIC_CATEGORIES_URL`. Explicit generation calls
   backend Ollama for grounded explanation selection; Python owns all amounts.
   Draft edits, rebalancing, adoption, and reload do not call the What-if model.
   See the [isolated demo guide](demo/what-if/README.md) for repeatable scenarios.
9. Reload the same browser session to check saved entries, preferences, and
   read/dismissed states. Previously dismissed recommendation IDs stay dismissed.

For repeatable demos, use a fresh browser profile or private session. It starts
with sample entries and some predefined demo suggestions, not an empty dataset.
Existing samples can already trigger alerts. Check the actual category budget and
recorded monthly total before choosing an amount that crosses a threshold.
A newly added category may have no daily target until the next day's allowance
plan; use an existing flexible category when demonstrating daily advice.

## Run on a physical phone

Get the browser flow working first. Your phone and computer need network access
to each other, and the Expo Go client must support this project's Expo SDK. If
there is an SDK mismatch, use web or a compatible development build.

Start FastAPI with `--host 0.0.0.0` instead of `--host 127.0.0.1`. Replace the two
local API hosts in `.env.local` with the backend computer's private LAN address:

```dotenv
EXPO_PUBLIC_CATEGORIES_URL=http://192.168.1.50:8000/api/categories
EXPO_PUBLIC_RECOMMENDATIONS_URL=http://192.168.1.50:8000/api/recommendations
```

`192.168.1.50` is an example: use your computer's actual address. Restart Expo,
then scan its QR code with a compatible client. `localhost` on a phone points to
that phone, not your computer. Allow local-network access through your computer's
firewall if needed. For a browser opened at a LAN address, also add that exact
frontend origin to `CORS_ORIGINS`. Production API URLs must use HTTPS; private
HTTP is permitted only for category/recommendation requests in development.

## Optional purchase classification and HTTPS tunnel

Manual entry and recommendation generation work without this step. To enable
**Suggest from name**, configure `TYPESAFE_API_KEY` in `backend/.env` and restart
FastAPI. Classification calls Jev; it does not use the local Ollama model.

The classification frontend requires HTTPS, including during development. If
using ngrok, keep FastAPI running and start a tunnel in another terminal:

```powershell
ngrok http 8000
```

Use the HTTPS address printed by your configured ngrok installation. Set all
three frontend URLs to that backend, replacing `<your-tunnel-host>`:

```dotenv
EXPO_PUBLIC_CLASSIFICATION_URL=https://<your-tunnel-host>/api/classify
EXPO_PUBLIC_CATEGORIES_URL=https://<your-tunnel-host>/api/categories
EXPO_PUBLIC_RECOMMENDATIONS_URL=https://<your-tunnel-host>/api/recommendations
```

Start ngrok **before** `npm start` / `npm.cmd start`. When the classification and
category URLs are both ngrok URLs, the startup hook reads the local ngrok agent
and updates them. It also updates an existing ngrok recommendation URL, or fills
an empty recommendation URL; a custom non-ngrok recommendation URL is preserved.
Restart Expo if the tunnel changes. `npx expo start` bypasses this npm hook.

For one shared team backend, use its common reachable API host; Ollama and private
provider settings then live on that server. Local `127.0.0.1` addresses always
refer to the machine running the client, so they cannot point at a teammate's
computer.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| `npm.ps1 cannot be loaded` | Use `npm.cmd` in PowerShell. |
| Missing Python imports | Run the backend pip install command using `backend/.venv`'s Python. Frontend `npm ci` does not install Python packages. |
| Missing `tzdata` or invalid timezone setup on Windows | Reinstall backend dependencies; `tzdata` is declared in `backend/pyproject.toml`. |
| `The service isn't available yet` | An endpoint variable is blank/missing in the running Expo bundle. Check the root `.env.local` and restart Expo with `--clear`. |
| `Couldn't reach the service` | Check that FastAPI is running, the URL/port is correct, and `/api/categories` opens from the client device. Check browser CORS errors too. |
| `Categories may be out of date` | Refresh Categories after fixing connectivity/configuration. A missing historical category ID preserves the local cache; restore that ID on the backend before refreshing. |
| Request goes to an old tunnel | Start ngrok before Expo, set the matching tunnel URLs, and restart Expo through npm. |
| `API URL sync failed` prevents startup | The configured ngrok URLs enable the hook, but the local agent/tunnel is unavailable. Start the intended tunnel, or switch all URLs back to your local browser configuration. |
| Browser CORS error | `CORS_ORIGINS` must be a JSON array containing the exact browser scheme, host, and port. Restart FastAPI. |
| Backend returns 404 for recommendations, or categories are a bare array | The running backend is an older/different checkout. Start frontend and backend from the same compatible version. |
| Model wording falls back | Check `ollama list`, `OLLAMA_MODEL`, any recommendation model override, and that Ollama is running on the backend machine. The HTTP response can still be 200 with `source: "fallback"`. |
| Ollama was started but advice still shows fallback | Successful fallback results are cached. Unchanged spending does not trigger another model request; a meaningful data change or new local date makes a new snapshot. |
| Suggestions take a long time | Allow model loading/generation to finish. Keep the default long frontend timeout; do not refresh repeatedly. |
| Error returns immediately when reopening Suggestions | Failed requests have a one-minute retry cooldown. Wait, then reopen after addressing the cause. Valid stored suggestions remain visible. |
| No daily suggestion | Check today's category spending, a positive monthly budget, flexible category type, and the saved target. It may be below 80%, missing a frozen target, or already dismissed. |
| Daily amount doesn't change after an entry or budget edit | Expected: the saved start-of-day plan stays stable for that local day. It is refreshed for a new local date/timezone on screen focus. |
| HTTP 422 from recommendations | Inspect the response's `detail` in browser Network tools or `/docs`. Check finite amounts, nonnegative budgets/goals, valid dates/timezone, unique IDs, valid category references, and an unmodified allowance plan. |
| `Categories changed elsewhere` | Another client saved a newer revision. Refresh and review the latest budgets before retrying your edit. |
| Classification fails but other features work | Check the backend-only `TYPESAFE_API_KEY`, HTTPS classification URL, and backend logs. Manual category selection is still available. |

## Storage and expected behavior

| Data | Where it lives |
| --- | --- |
| Transactions, goals, preferences, recommendation statuses, notification states | Device/browser AsyncStorage; no user accounts exist yet. |
| Generated response cache and daily allowance plan | Separate local AsyncStorage key, `budget-planner:local-demo:suggestions:v1`. |
| Category names and monthly budgets | Backend SQLite database, normally `backend/data/categories.sqlite3`. |
| Local model | Ollama installation on the backend computer. |

Each teammate can run an independent backend for independent budgets. Anyone
connecting to **the same backend shares category names and budgets**. Categories
load automatically from it. Keep the database across backend restarts; editing
`default_categories.json` only changes the initial seed for a new database.
Authentication and per-user server storage are not implemented.

Monthly category reviews can retire categories after explicit user approval.
Archived categories and the applied-review month are cached with the active list;
old entries keep their IDs and category names. Current spending recommendations
analyze active categories only, excluding known retired-category entries from
that request without deleting or reassigning them in local history. Unknown IDs
still fail validation. Retired categories do not generate limit alerts or budget
adjustment proposals. Existing notification preferences, read/dismissed states,
and the saved daily allowance plan remain intact.


**Settings ? Data ? Reset app** restores sample entries/goals and resets local
preferences, recommendation state, and daily targets. It does not create an empty
transaction history and does not reset the shared backend category database.
Private browser data is temporary and may disappear when its session closes.

The daily allowance uses the start-of-day remaining monthly budget divided by
calendar days left **including today**, rounded down to cents and bounded at zero.
Refunds reduce recorded net spending. Fixed categories and unusable budgets do
not produce daily targets. An existing saved plan is reused across ordinary
same-day transactions, budget/history edits, and reloads. Unreadable targets pause
generation rather than being silently discarded.

A stable snapshot fingerprint prevents duplicate unchanged requests. The shared
store rejects outdated responses, preserves accepted/dismissed statuses, and
retires advice whose conditions no longer apply. Notification preferences do not
disable recommendations. A category-limit alert and a recommendation notification
can both be present, but repeated generation keeps one notification per
recommendation ID. Alerts are in-app only; email, device push, background generation,
and habit-change detection are outside the current implementation.

## Verification commands

Windows PowerShell:

```powershell
npm.cmd run typecheck
.\backend\.venv\Scripts\python.exe -m pip check
```

macOS/Linux:

```bash
npm run typecheck
./backend/.venv/bin/python -m pip check
```

No automated test files are included. Use the workflow above for an interactive
smoke check. Keep `.env.local`, `backend/.env`, credentials, virtual environments,
`node_modules`, generated output, and category database files out of commits;
commit the example configuration templates instead.

Detailed references: [backend and analysis modules](backend/README.md),
[shared category API](backend/CATEGORIES.md), and [shared Ollama client](backend/LOCAL_LLM.md).

## User flow

The app is a single page with no tab bar or menu. Each section is tapped
into for more detail; everything else is reached from inside those details.

```
Onboarding (first launch only)
  income -> one goal -> starting categories
        |
        v
Single page (index)                 header: bell (alerts) · settings
  |
  +-- Section 1: Today's spending ---> /entries   (all entries grouped by day)
  |     today's total + items                      -> review category / category detail
  |     "+ Add an entry" -> /add-expense (amount + name -> ranked category suggestions -> saved)
  |
  +-- Section 2: Daily suggestions --> /suggestions (all suggestions + alerts)
  |     compact browsable card                      -> recommendation detail ("View details")
  |                                                    -> Apply / Try in What-if / Not now
  |
  +-- Section 3: Overall budget -----> /graph      (same graph + split by category)
        day / week / month toggle                   -> category detail
        solid = spent, dotted = projected,          -> /what-if (generate / compare / preview)
        dashed = PROPOSED line                            -> /goals
        tap the proposed line -> panel with the gap, categories ahead of pace,
                                 suggestions that close it, "Rebalance in What-if"
```

## How the screens map to the report's design principles

| Report principle | Where it shows up |
| --- | --- |
| Minimize manual input (Fig. 1) | `add-expense.tsx` — type only an amount and a name; categories are suggested, ranked best match first, and re-ranked as you type (`lib/categoryRanking.ts` on the device, refined by the backend classifier when one is configured) |
| Automate based on confidence (Fig. 2) | Threshold UI in `settings.tsx`; in `add-expense.tsx` a best match at or above the threshold is selected for you, below it you tap one; review UI in `review-expense.tsx` |
| Minimal but useful data (Fig. 3) | `index.tsx` is the single simplified page; `entries.tsx`, `suggestions.tsx`, `graph.tsx`, `category/[id].tsx` and `recommendation/[id].tsx` are the detailed views, only on tap |
| Meaningful notifications (Fig. 4) | `alerts.tsx` (from the bell) — limit / habit / suggestion alerts plus per-type preferences |
| What-if scenarios with ripple effects | `what-if.tsx` — temporary preferences, backend-generated alternatives, editable drafts, and explicit reviewed adoption with revision checks; fixed allocations stay unchanged |
| Interactive forecast / proposed line | `components/BudgetGraph.tsx` + `ProposedLinePanel.tsx` — tapping the dashed plan line explains the gap and lists ways to close it |
| Explainable, non-judgmental recommendations | `recommendation/[id].tsx` — why, evidence, exact changes, Accept / Try / Not now |
| Goal-centred | `goals.tsx`; goal pace is the main ripple output in What-if |
| Non-punitive tone | Amber "approaching" instead of red; pace marker shows time-elapsed, copy is forward-looking |

## Project layout

The Expo frontend stays at the repository root. `backend/` contains the Python
service and its module/API documentation.

```
src/
  app/                    expo-router routes
    _layout.tsx           root stack + onboarding gate (no tabs)
    onboarding.tsx
    index.tsx             the single page: 3 sections
    entries.tsx           section 1 detail
    suggestions.tsx       section 2 detail
    graph.tsx             section 3 detail (graph split by category)
    what-if.tsx, goals.tsx, alerts.tsx   reached from inside details / bell
    add-expense.tsx       modal
    review-expense.tsx    modal
    category/[id].tsx
    recommendation/[id].tsx
    settings.tsx
  components/             small shared UI pieces
    BudgetGraph.tsx       SVG line graph (actual / projected / proposed)
    ProposedLinePanel.tsx what appears when the proposed line is tapped
    OverallGraph.tsx      graph + panel + shared series hook
    CategorySuggestions.tsx  ranked category suggestions on the Add an entry screen
  constants/theme.ts      colours, spacing, type scale
  lib/
    types.ts              domain types (Category, Transaction, Recommendation, ...)
    graph.ts              period windows, cumulative series, per-day grouping
    categoryRanking.ts    on-device category matcher (name, past entries, amount) + classifier overlay
    mockData.ts           seed data
    purchaseClassification.ts  text-only classification request; top pick plus ranked categories
    categories.ts         revisioned shared category retrieval/saving
    recommendations.ts    recommendation API contract and snapshot fingerprint
    suggestionCache.ts    request deduplication and saved daily targets
    useSuggestions.ts     automatic screen-focus integration
    notifications.ts      notification reconciliation and visibility
    api.ts                shared JSON transport
    store.tsx             shared React context + reducer with local persistence
    format.ts             money / date / confidence display helpers
backend/
  app/
    main.py               FastAPI app, settings, and route registration
    category.py           category endpoint and shared loader
    classification.py     text-only classification endpoint and models
    llm.py                shared local Ollama transport
    recommendations.py    POST /api/recommendations pipeline
    spending_analysis.py, daily_spending_analysis.py
    recommendation_candidates.py, daily_recommendation_candidates.py
    recommendation_service.py   validated wording and deterministic fallback
  pyproject.toml          separate Python dependencies
```

## Next steps (not in this skeleton)

- Extend amount/currency extraction and transaction editing. Add entry already saves amount, description, and category; categories are ranked live from amount + name.
- Keep the classifier and on-device matcher on the same category list. Categories unique to one side can still fall through to local ranking alone.
- Replace demo data in `lib/mockData.ts` as real data flows are implemented.
- Add authentication and per-user storage; local prototype persistence is already implemented.
- Push notifications via `expo-notifications` driven by the Alerts preferences.
