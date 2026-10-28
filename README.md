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

```
Onboarding (first launch only)
  income -> one goal -> starting categories
        |
        v
+-----------------------------------------------------------+
|  Home  |  Insights  |  What-if  |  Goals  |  Alerts         |  (tabs)
+-----------------------------------------------------------+
   |          |            |                    |
   |          |            |                    +-> Recommendation detail / Category detail
   |          +-> Recommendation detail ("Why this?") -> Apply / Try in What-if / Not now
   |
   +-> Add expense -> classify via configured backend -> category suggestion (not saved)
   +-> Review category (existing pending demo transactions) -> pick / confirm
   +-> Category detail -> transactions, fixed/flexible, "Adjust in What-if"
   +-> Settings -> confidence threshold, income, reset
```

## How the screens map to the report's design principles

| Report principle | Where it shows up |
| --- | --- |
| Minimize manual input (Fig. 1) | `add-expense.tsx` — one-line entry, JSON request, and category suggestion when a backend is configured |
| Automate based on confidence (Fig. 2) | Threshold UI in `settings.tsx` and review UI in `review-expense.tsx`; automatic transaction saving is not implemented |
| Minimal but useful data (Fig. 3) | `(tabs)/index.tsx` is the simplified view; `category/[id].tsx` and `recommendation/[id].tsx` are the detailed views, only on tap |
| Meaningful notifications (Fig. 4) | `(tabs)/alerts.tsx` — limit / habit / suggestion alerts plus per-type preferences |
| What-if scenarios with ripple effects | `(tabs)/what-if.tsx` — sliders for flexible categories only; fixed/recurring are locked; live "freed up" and goal-pace panel |
| Explainable, non-judgmental recommendations | `recommendation/[id].tsx` — why, evidence, exact changes, Accept / Try / Not now |
| Goal-centred | `(tabs)/goals.tsx`; goal pace is the main ripple output in What-if |
| Non-punitive tone | Amber "approaching" instead of red; pace marker shows time-elapsed, copy is forward-looking |

## Project layout

The Expo frontend stays at the repository root. `backend/` contains the Python
service; `docs/` holds product context and API contracts.

```
src/
  app/                    expo-router routes
    _layout.tsx           root stack + onboarding gate
    onboarding.tsx
    (tabs)/               Home, Insights, What-if, Goals, Alerts
    add-expense.tsx       modal
    review-expense.tsx    modal
    category/[id].tsx
    recommendation/[id].tsx
    settings.tsx
  components/             small shared UI pieces
  constants/theme.ts      colours, spacing, type scale
  lib/
    types.ts              domain types (Category, Transaction, Recommendation, ...)
    mockData.ts           seed data
    purchaseClassification.ts  text-only classification request and normalized response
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

- Add amount/currency extraction, correction, confirmation, and saving. The input currently keeps text only while the screen is mounted and does not create transactions.
- Replace demo data in `lib/mockData.ts` as real data flows are implemented.
- Persist state (AsyncStorage / SecureStore) and add auth.
- Real charts (e.g. `react-native-svg` / `victory-native`) in place of the plain progress bars.
- Push notifications via `expo-notifications` driven by the Alerts preferences.
