"""Persistent global categories shared by the frontend and Jev."""

import json
import sqlite3
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from starlette.concurrency import run_in_threadpool

router = APIRouter(tags=["categories"])
NonemptyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class Category(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    id: NonemptyText
    name: NonemptyText
    emoji: str = Field(max_length=32)
    budget: float = Field(ge=0, allow_inf_nan=False)
    elasticity: Literal["fixed", "elastic"]
    recurring: bool


class CategorySnapshot(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    revision: int = Field(ge=1)
    categories: list[Category] = Field(min_length=1, max_length=255)

    @model_validator(mode="after")
    def unique_categories(self):
        if len({c.id for c in self.categories}) != len(self.categories):
            raise ValueError("Category IDs must be unique")
        if len({c.name.casefold() for c in self.categories}) != len(self.categories):
            raise ValueError("Category names must be unique")
        return self


class CategoryStore:
    def __init__(self, path: Path):
        self.path = path

    def connect(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        db = sqlite3.connect(self.path, timeout=5)
        db.execute("CREATE TABLE IF NOT EXISTS category_list (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, data TEXT NOT NULL)")
        if db.execute("SELECT 1 FROM category_list WHERE id=1").fetchone() is None:
            initial = Path(__file__).with_name("default_categories.json").read_text(encoding="utf-8")
            CategorySnapshot(revision=1, categories=json.loads(initial))
            db.execute("INSERT OR IGNORE INTO category_list VALUES (1, 1, ?)", (initial,))
        db.commit()
        return db

    def read(self) -> CategorySnapshot:
        db = self.connect()
        try:
            revision, data = db.execute("SELECT revision, data FROM category_list WHERE id=1").fetchone()
            return CategorySnapshot(revision=revision, categories=json.loads(data))
        finally:
            db.close()

    def save(self, incoming: CategorySnapshot) -> CategorySnapshot:
        db = self.connect()
        try:
            with db:
                db.execute("BEGIN IMMEDIATE")
                revision, data = db.execute("SELECT revision, data FROM category_list WHERE id=1").fetchone()
                if revision != incoming.revision:
                    raise HTTPException(409, "Categories changed elsewhere. Refresh and review before saving again.")
                previous_ids = {c["id"] for c in json.loads(data)}
                if not previous_ids.issubset({c.id for c in incoming.categories}):
                    raise HTTPException(422, "Removing category IDs is not supported; historical entries must keep their categories.")
                updated = CategorySnapshot(revision=revision + 1, categories=incoming.categories)
                db.execute("UPDATE category_list SET revision=?, data=? WHERE id=1", (updated.revision, json.dumps([c.model_dump() for c in updated.categories])))
                return updated
        finally:
            db.close()


async def load_categories(store: CategoryStore) -> list[Category]:
    return (await run_in_threadpool(store.read)).categories


@router.get("/categories", response_model=CategorySnapshot)
async def get_categories(request: Request) -> CategorySnapshot:
    return await run_in_threadpool(request.app.state.categories.read)


@router.put("/categories", response_model=CategorySnapshot)
async def save_categories(body: CategorySnapshot, request: Request) -> CategorySnapshot:
    return await run_in_threadpool(request.app.state.categories.save, body)
