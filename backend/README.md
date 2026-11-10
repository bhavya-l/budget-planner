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
    default_categories.json  initial category list (seeded once)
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

`GET /api/categories` returns `{ revision, categories }` from the persistent shared
SQLite store. `PUT /api/categories` saves additions/edits with revision conflict
checks. The frontend and Jev use this same list. See [category API and migration](CATEGORIES.md).

`POST /api/classify` still accepts only `{ "text": "..." }` and returns
`{ "categoryId": "...", "confidence": 0.75 }`. It uses the current category IDs
and names as Jev Choice criteria. No transactions are stored by the backend.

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
