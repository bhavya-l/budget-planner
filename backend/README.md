# Jev classification backend

A minimal Python 3.11+ / FastAPI backend for the purchase-classification flow.

```text
backend/
  app/
    __init__.py
    main.py             FastAPI app, settings, CORS, router registration
    category.py         GET /api/categories and shared category loader
    mock_categories.json  temporary editable demo categories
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

`GET /api/categories` returns seven mock categories in the frontend's `Category[]`
shape, matching the existing demo category IDs. `POST /api/classify` accepts only `{ "text": "..." }` and defines
`{ "categoryId": "...", "confidence": 0.75, "ranked": [{ "categoryId": "...", "confidence": 0.75 }, ...] }`
as its successful response shape. `ranked` lists every category with its probability,
best match first, and drives the ranked suggestions on the app's Add an entry screen.
A null category ID means clarification is needed.

Both routes call `category.load_categories()` directly. It reads and validates
`app/mock_categories.json` on each call, so editing that file updates both paths.
This is shared demo data, not per-user storage. Classification sends the purchase
text as Jev's `state`, using every category ID/name as Choice `criteria` and
`model: "jev-latest"`. It validates the provider answer and returns the selected
ID and confidence. Nothing is saved as a transaction.

Set `TYPESAFE_API_KEY` in `backend/.env` and restart the backend to enable the call.
The key stays server-side. Missing/rejected credentials return 503, upstream
failures or malformed answers return 502, rate limits return 429, and timeouts
return 504. Invalid purchase bodies return 422. Provider calls have a 12-second
overall deadline with no automatic retries.

See [the API contracts](../docs/PURCHASE_CLASSIFICATION.md) for examples. Real
user-specific category storage and authentication remain future work. This is
currently a local development prototype.

The frontend requires HTTPS. For local development, expose port 8000 through an
HTTPS tunnel/reverse proxy and set the root `.env.local` to:

```dotenv
EXPO_PUBLIC_CLASSIFICATION_URL=https://<host>/api/classify
EXPO_PUBLIC_CATEGORIES_URL=https://<host>/api/categories
```

Restart Expo after changing the URL. The backend must be reachable at both configured URLs. No test files or test dependencies are included.
