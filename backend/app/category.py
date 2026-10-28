"""Category retrieval shared by the API and purchase classification."""

from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, TypeAdapter

router = APIRouter(tags=["categories"])
NonemptyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class Category(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    id: NonemptyText
    name: NonemptyText
    emoji: str
    budget: float = Field(ge=0, allow_inf_nan=False)
    elasticity: Literal["fixed", "elastic"]
    recurring: bool


async def load_categories() -> list[Category]:
    # Temporary shared demo data; replace with user-owned storage later.
    data = Path(__file__).with_name("mock_categories.json").read_text(encoding="utf-8")
    return TypeAdapter(list[Category]).validate_json(data)


@router.get(
    "/categories",
    response_model=list[Category],
)
async def get_categories() -> list[Category]:
    return await load_categories()
