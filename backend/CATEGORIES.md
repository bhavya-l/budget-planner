# Shared category list

There is one global list per backend installation (no user accounts yet). Both the
Expo app and Jev use it. Categories, including their budgets, persist in SQLite at
`backend/data/categories.sqlite3`; override `CATEGORIES_DB_PATH` in `backend/.env`
if needed. Keep that file across backend restarts. It is excluded from Git.

`app/default_categories.json` defines the seven starting categories and existing
starter allocations once, when the database is created. The existing IDs are kept
so previously recorded purchases remain valid. Editing that seed after startup
does not change the active list. There is no frontend seed category list anymore.

## API

GET `/api/categories` returns an envelope (changed from the previous bare array):

```json
{
  "revision": 1,
  "categories": [
    {"id":"dining","name":"Eating Out","emoji":"🍔","budget":180,
     "elasticity":"elastic","recurring":false}
  ]
}
```

PUT `/api/categories` accepts the same shape: the revision last retrieved plus
**the complete proposed list**. It atomically saves additions and edits and returns
the new list with an incremented revision. A stale revision returns 409; fetch the
latest list and have the user review before resubmitting. Invalid bodies, duplicate
IDs/names (names are case-insensitive), fewer than 1 or more than 255 categories,
and removing existing IDs return 422. Deletion/archiving needs an explicit future
history-migration design and is not exposed. Renaming keeps the ID stable.

POST `/api/classify` is unchanged: `{ "text": "Coffee" }` returns
`{ "categoryId": "...", "confidence": 0.9 }`. Jev builds its choices from the
current database on every call. Its provider, prompt, validation, and timeout are
unchanged. It never receives the frontend's cached list.

## Frontend behavior

`BudgetProvider` loads the list on startup and app foreground. The category picker,
onboarding, reports, and other screens consume this one shared store. Creation,
What-if plan application, and recommendation budget application await the PUT
before updating the UI. Failed saves keep the previous accepted list and show a
retry/refresh path. Concurrent writes are rejected rather than silently overwriting.
The entry form refreshes categories after classification to resolve IDs created
by another client. AsyncStorage keeps a cache for offline viewing; writes require
connectivity. A fresh installation waits for category retrieval rather than using
a separate local default list. Reset app clears local demo state, not the shared
backend list.

The shared backend names and budgets load automatically, without an import or
migration choice. Locally saved categories serve as the offline cache. If the
backend list is missing a previously saved category ID from both active and archived categories, the app keeps that cache
and displays a refresh error so historical entries do not lose their categories.
Restore the missing IDs on the backend before refreshing. Loading categories does
not upload local names/budgets or reassign transactions.

## Development

Deploy/restart frontend and backend together because GET now returns an envelope.
Keep `EXPO_PUBLIC_CATEGORIES_URL` and `EXPO_PUBLIC_CLASSIFICATION_URL` on the same
backend. No new dependency is needed (Python's standard SQLite library is used).
Teammates sharing a backend share categories **and budgets**. Independent users need
authentication and per-user storage before this becomes a multi-user deployment.

Start the backend and `ngrok http 8000` before `npm start` or `npm run web`.
The npm Expo commands automatically sync configured ngrok URLs from the local
ngrok agent before launching. Keep ngrok running when restarting Expo. If the tunnel
changes while Expo is already running, restart Expo via npm to sync again.
Direct `npx expo start` bypasses the hook; run `npm run sync:api` first.
Custom non-ngrok API configurations are preserved. Browser API requests include
`ngrok-skip-browser-warning`; backend CORS permits that header.


Monthly review updates use POST `/api/categories/apply-review`, rather than PUT.
The body contains `revision`, the full resulting active `categories`,
`effectiveMonth` (YYYY-MM), and an IANA `timezone`. Only the current month is
accepted, once per month. Previous and resulting plans are saved atomically in
SQLite with the revision update. GET/PUT responses now also contain
`archivedCategories` (retired categories for historical lookup) and `appliedMonth`
(the most recently applied month or null). Classification still reads only
`categories`. Retired IDs cannot be reused. Existing transactions stay unchanged.


The frontend retains archived categories for historical lookup and preserves
`appliedMonth` in its cache. Current recommendation snapshots include active
categories and their entries only; transactions in known retired categories stay
in local history and are not reassigned to replacement categories. Archived
category details are read-only. Ordinary PUT saves keep archive metadata from the
server, and previously saved daily targets are not reset by a category review.

### Full prototype reset

`POST /api/categories/reset` takes no fields and returns a `CategorySnapshot`.
It atomically restores `default_categories.json`, deletes all category reviews,
and advances the revision. The response has empty `archivedCategories` and null
`appliedMonth`. Old revisions cannot save over the reset. This shared,
account-free prototype endpoint affects all clients' backend category state.
Settings → Reset app then clears this client's local records, reports, suggestion
cache and preferences and returns to onboarding. Backend and local storage errors
are surfaced with a retry; the app does not claim a successful offline reset.
