"""Small selection helpers shared by category-review stages."""


from typing import Annotated
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints

NonemptyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class SnapshotPurchase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: NonemptyText
    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
    amountCents: int = Field(gt=0, strict=True)
    categoryId: NonemptyText
    date: AwareDatetime


def get_purchases_by_category(purchases: list[dict], category_id: str) -> list[dict]:
    """Select by stable category ID from snapshot purchases or frontend transactions.

    Returns copies of the records. Month/confirmation filtering belongs to the
    snapshot builder; this helper does not perform it again.
    """
    if not isinstance(category_id, str) or not category_id.strip():
        raise ValueError("A category ID is required.")
    if not isinstance(purchases, list) or any(
        not isinstance(purchase, dict) or not isinstance(purchase.get("categoryId"), str)
        for purchase in purchases
    ):
        raise ValueError("Purchases must be a list of records with categoryId fields.")
    return [dict(purchase) for purchase in purchases if purchase["categoryId"] == category_id]
