"""Persistent global categories shared by the frontend and Jev."""

import json
import sqlite3
from pathlib import Path
from datetime import datetime
from decimal import Decimal
from zoneinfo import ZoneInfo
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
    categories: list[Category] = Field(max_length=255)

    archivedCategories: list[Category] = Field(default_factory=list)
    appliedMonth: str | None = None

    @model_validator(mode="after")
    def unique_categories(self):
        if len({c.id for c in self.categories}) != len(self.categories):
            raise ValueError("Category IDs must be unique")
        if len({c.name.casefold() for c in self.categories}) != len(self.categories):
            raise ValueError("Category names must be unique")
        return self


class CategoryUpdate(CategorySnapshot):
    categories: list[Category] = Field(min_length=1, max_length=255)

    @model_validator(mode="after")
    def valid_plan(self):
        if not any(c.id == "other" for c in self.categories):
            raise ValueError("Other must remain available")
        if any(Decimal(str(c.budget)) * 100 % 1 for c in self.categories):
            raise ValueError("Budgets must have at most two decimal places")
        return self


class CategoryStore:
    def __init__(self, path: Path):
        self.path = path

    def connect(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        db = sqlite3.connect(self.path, timeout=5)
        db.execute("CREATE TABLE IF NOT EXISTS category_list (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, data TEXT NOT NULL)")
        if db.execute("SELECT 1 FROM category_list WHERE id=1").fetchone() is None:
            db.execute("INSERT OR IGNORE INTO category_list VALUES (1, 1, '[]')")
        db.execute("CREATE TABLE IF NOT EXISTS category_reviews (month TEXT PRIMARY KEY, before_data TEXT NOT NULL, after_data TEXT NOT NULL)")
        db.commit()
        return db

    def read(self) -> CategorySnapshot:
        db = self.connect()
        try:
            revision, data = db.execute("SELECT revision, data FROM category_list WHERE id=1").fetchone()
            return self.snapshot(db, revision, json.loads(data))
        finally:
            db.close()

    def reset(self) -> CategorySnapshot:
        """Start a new prototype run; invalidate every pre-reset category revision."""
        db = self.connect()
        try:
            with db:
                db.execute("BEGIN IMMEDIATE")
                revision = db.execute("SELECT revision FROM category_list WHERE id=1").fetchone()[0]
                db.execute("DELETE FROM category_reviews")
                db.execute("UPDATE category_list SET revision=?, data='[]' WHERE id=1", (revision + 1,))
                return CategorySnapshot(revision=revision + 1, categories=[])
        finally:
            db.close()

    def snapshot(self, db, revision, categories):
        archived = {}
        rows = db.execute("SELECT month, before_data FROM category_reviews ORDER BY month").fetchall()
        for _, data in rows:
            for category in json.loads(data):
                archived[category["id"]] = category
        active = {c["id"] if isinstance(c, dict) else c.id for c in categories}
        return CategorySnapshot(revision=revision, categories=categories,
            archivedCategories=[c for key, c in archived.items() if key not in active],
            appliedMonth=rows[-1][0] if rows else None)

    def for_month(self, month):
        db = self.connect()
        try:
            row = db.execute("SELECT before_data FROM category_reviews WHERE month > ? ORDER BY month LIMIT 1", (month,)).fetchone()
            if row:
                return [Category.model_validate(c) for c in json.loads(row[0])]
            return self.read().categories
        finally:
            db.close()

    def apply(self, incoming, month):
        db = self.connect()
        try:
            with db:
                db.execute("BEGIN IMMEDIATE")
                revision, data = db.execute("SELECT revision, data FROM category_list WHERE id=1").fetchone()
                if revision != incoming.revision:
                    raise HTTPException(409, "Categories changed. Refresh the report before applying.")
                if db.execute("SELECT 1 FROM category_reviews WHERE month >= ?", (month,)).fetchone():
                    raise HTTPException(409, "A category review has already been applied for this month.")
                if not any(c.id == "other" for c in incoming.categories):
                    raise HTTPException(422, "Other must remain available.")
                previous = {c["id"] for c in json.loads(data)}
                if abs(len(incoming.categories) - len(previous)) > 2:
                    raise HTTPException(422, "Category count may change by at most two.")
                archived = {c.id for c in self.snapshot(db, revision, json.loads(data)).archivedCategories}
                if archived & {c.id for c in incoming.categories}:
                    raise HTTPException(422, "Retired category IDs cannot be reused.")
                if any(Decimal(str(c.budget)) * 100 % 1 for c in incoming.categories):
                    raise HTTPException(422, "Budgets must have at most two decimal places.")
                output = json.dumps([c.model_dump() for c in incoming.categories])
                db.execute("INSERT INTO category_reviews VALUES (?, ?, ?)", (month, data, output))
                db.execute("UPDATE category_list SET revision=?, data=? WHERE id=1", (revision + 1, output))
                return self.snapshot(db, revision + 1, incoming.categories)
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
                retired_ids = {c.id for c in self.snapshot(db, revision, json.loads(data)).archivedCategories}
                if retired_ids & {c.id for c in incoming.categories}:
                    raise HTTPException(422, "Retired category IDs cannot be reused.")
                updated = self.snapshot(db, revision + 1, incoming.categories)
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
async def save_categories(body: CategoryUpdate, request: Request) -> CategorySnapshot:
    return await run_in_threadpool(request.app.state.categories.save, body)


@router.post("/categories/reset", response_model=CategorySnapshot)
async def reset_categories(request: Request) -> CategorySnapshot:
    return await run_in_threadpool(request.app.state.categories.reset)


class ApplyCategoryReview(CategoryUpdate):
    effectiveMonth: str = Field(pattern=r"^\d{4}-\d{2}$")
    timezone: str


@router.post("/categories/apply-review", response_model=CategorySnapshot)
async def apply_review(body: ApplyCategoryReview, request: Request):
    try:
        current_month = datetime.now(ZoneInfo(body.timezone)).strftime("%Y-%m")
    except (KeyError, ValueError):
        raise HTTPException(422, "Invalid timezone")
    if body.effectiveMonth != current_month:
        raise HTTPException(422, "Reviews can only be applied to the current month.")
    return await run_in_threadpool(request.app.state.categories.apply, body, body.effectiveMonth)
