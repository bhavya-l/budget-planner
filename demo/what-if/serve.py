"""Demo-only server: every run uses a new temporary category database, never user data."""

import argparse
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'backend'))
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--port", type=int, default=8019)
parser.add_argument("--llm", choices=("live", "fallback"), default="live")
parser.add_argument("--model", default="llama3.2:3b")
args = parser.parse_args()
os.environ["WHAT_IF_LLM_ENABLED"] = "true" if args.llm == "live" else "false"
os.environ["WHAT_IF_LLM_MODEL"] = args.model
os.environ["CORS_ORIGINS"] = '["http://localhost:8089","http://127.0.0.1:8089"]'

import uvicorn
from app.main import app
from app.category import CategoryStore, CategoryUpdate
from build_snapshot import snapshot, storage

with tempfile.TemporaryDirectory(prefix="what-if-demo-") as directory:
    store = CategoryStore(Path(directory) / "categories.sqlite3")
    initial = store.read()
    seed = storage(snapshot())["state"]["categories"]
    saved = store.save(CategoryUpdate(revision=initial.revision, categories=seed))
    app.state.categories = store
    print(f"Isolated What-if demo. Category revision {saved.revision}; mode {args.llm}. User databases and environment files are untouched.")
    uvicorn.run(app, host="127.0.0.1", port=args.port)
