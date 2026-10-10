# Budget Visualizer — UI skeleton

Team Turtle (CSCE 634): Ethan Ghoreishi, Bhavya Lamba, Justin Liu

A barebones React Native + TypeScript (Expo) front end that lays out the user
flow described in the Phase 1 report. All data is in-memory mock data; there is
no backend, persistence, or real categorizer yet.

## Run it in Expo Go

```bash
npm install
npx expo start
```

Scan the QR code with the Expo Go app (Android) or the Camera app (iOS).
Press `r` in the terminal to reload, `j` to open dev tools.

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
   +-> Add expense (one line)  --high confidence-->  saved, back to Home
   |                           --low confidence--->  Review category -> pick / confirm
   +-> Category detail -> transactions, fixed/flexible, "Adjust in What-if"
   +-> Settings -> confidence threshold, income, reset
```

## How the screens map to the report's design principles

| Report principle | Where it shows up |
| --- | --- |
| Minimize manual input (Fig. 1) | `add-expense.tsx` — single text line, amount + category extracted live (`lib/categorize.ts`) |
| Automate based on confidence (Fig. 2) | Threshold in `settings.tsx`; `add-expense.tsx` auto-saves above it, routes to `review-expense.tsx` below it |
| Minimal but useful data (Fig. 3) | `(tabs)/index.tsx` is the simplified view; `category/[id].tsx` and `recommendation/[id].tsx` are the detailed views, only on tap |
| Meaningful notifications (Fig. 4) | `(tabs)/alerts.tsx` — limit / habit / suggestion alerts plus per-type preferences |
| What-if scenarios with ripple effects | `(tabs)/what-if.tsx` — sliders for flexible categories only; fixed/recurring are locked; live "freed up" and goal-pace panel |
| Explainable, non-judgmental recommendations | `recommendation/[id].tsx` — why, evidence, exact changes, Accept / Try / Not now |
| Goal-centred | `(tabs)/goals.tsx`; goal pace is the main ripple output in What-if |
| Non-punitive tone | Amber "approaching" instead of red; pace marker shows time-elapsed, copy is forward-looking |

## Project layout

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
    categorize.ts         mock one-line parser (amount + category + confidence)
    store.tsx             React context + reducer (in-memory state)
    format.ts             money / date helpers
```

## Next steps (not in this skeleton)

- Replace `lib/categorize.ts` and `lib/mockData.ts` with backend API calls.
- Persist state (AsyncStorage / SecureStore) and add auth.
- Real charts (e.g. `react-native-svg` / `victory-native`) in place of the plain progress bars.
- Push notifications via `expo-notifications` driven by the Alerts preferences.
