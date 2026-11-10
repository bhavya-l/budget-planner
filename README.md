# Budget Visualizer

Team Turtle (CSCE 634): Ethan Ghoreishi, Bhavya Lamba, Justin Liu

A barebones React Native + TypeScript (Expo) front end that lays out the user
flow described in the Phase 1 report. Dashboard data is currently mocked, while purchase classification uses Jev.
There is no transaction persistence yet. The Python/FastAPI backend lives in `backend/`. Purchase entry
sends text-only classification requests and retrieves categories separately. The
backend exposes matching routes; categories come from backend mock JSON, and classification calls Jev with a server-side API key.
See [the classification contract](docs/PURCHASE_CLASSIFICATION.md) for setup,
request/response examples, and the official TypeSafe sources.

## Run it in Expo Go

```bash
npm install
npx expo start
```

Scan the QR code with the Expo Go app (Android) or the Camera app (iOS).
Press `r` in the terminal to reload, `j` to open dev tools.

## Run the backend

See [backend setup](backend/README.md) for virtual environment
installation, starting FastAPI, and configuration. The development API
provides interactive docs at `/docs` and a validated
`POST /api/classify` endpoint. Frontend and backend dependencies are installed separately.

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
  |     compact browsable card                      -> recommendation detail ("Why this?")
  |                                                    -> Apply / Try in What-if / Not now
  |
  +-- Section 3: Overall budget -----> /graph      (same graph + split by category)
        day / week / month toggle                   -> category detail
        solid = spent, dotted = projected,          -> /what-if (sliders, ripple to goal)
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
| What-if scenarios with ripple effects | `what-if.tsx` — sliders for flexible categories only; fixed/recurring are locked; live "freed up" and goal-pace panel |
| Interactive forecast / proposed line | `components/BudgetGraph.tsx` + `ProposedLinePanel.tsx` — tapping the dashed plan line explains the gap and lists ways to close it |
| Explainable, non-judgmental recommendations | `recommendation/[id].tsx` — why, evidence, exact changes, Accept / Try / Not now |
| Goal-centred | `goals.tsx`; goal pace is the main ripple output in What-if |
| Non-punitive tone | Amber "approaching" instead of red; pace marker shows time-elapsed, copy is forward-looking |

## Project layout

The Expo frontend stays at the repository root. `backend/` contains the Python
service; `docs/` holds product context and API contracts.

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
    categories.ts         independent category retrieval
    api.ts                shared JSON transport
    store.tsx             React context + reducer (in-memory state)
    format.ts             money / date / confidence display helpers
backend/
  app/
    main.py               FastAPI app, settings, and route registration
    category.py           category endpoint and shared loader
    classification.py     text-only classification endpoint and models
  pyproject.toml          separate Python dependencies
```

## Next steps (not in this skeleton)

- Send the app's own categories to the classifier. The backend still classifies against its shared demo list, so categories that exist only in the app are ranked by the on-device matcher alone.
- Replace demo data in `lib/mockData.ts` as real data flows are implemented.
- Persist state (AsyncStorage / SecureStore) and add auth.
- Push notifications via `expo-notifications` driven by the Alerts preferences.
