# Fictional purchase pool

`purchases.json` contains 144 fictional purchase examples for manually exercising
Jev classification and building future demo scenarios. It is a sampling pool,
not one person's monthly transaction history. It is loaded only when the user taps DEMO on the Daily Purchases screen.
Generated transactions persist locally through the existing AsyncStorage flow;
they are not uploaded as transactions to the backend.

## Contents

| Baseline category | Clear examples |
| --- | ---: |
| Rent | 8 |
| Utilities | 12 |
| Groceries | 22 |
| Eating Out | 30 |
| Transport | 18 |
| Fun & Social | 14 |
| Other | 28 |

There are also 12 deliberately ambiguous or mixed-purpose examples, such as
“Amazon order”, “Paid Sam back”, and “Lunch and groceries”. The broader pool
includes coffee shops versus coffee bought for home, delivery versus groceries,
repeated pet-care/health/education purchases, and isolated large household purchases.

## Fields and usage

- `id`: stable fixture ID, not an accepted transaction ID.
- `description`: input for the purchase Name field and Jev's `{ "text": ... }` request.
- `amountCents`: integer USD cents; divide by 100 for the existing app amount field.
- `expectedCategoryIds`: manual demo expectations against the initial seven
  categories in `backend/app/default_categories.json`. These are not predictions
  or instructions to Jev. Multiple values indicate plausible interpretations;
  an empty list indicates insufficient information. They are not exhaustive gold
  labels for ambiguous purchases and must be revisited if the category list changes.
- `clarity`: `clear` or `ambiguous`, for choosing demo difficulty.
- `note`: explanation of ambiguity where relevant.

The top-level `fictional: true` labels the fixture pool only. Prepared demo entries
use exactly the same fields as manually saved transactions: `id`, `description`,
`amount`, `categoryId`, `date`, `confidence`, and `confirmed`. The monthly snapshot
does not distinguish their origin; it includes confirmed entries in the chosen month.

Only send `description` to classification. Do not send expected categories, clarity,
or notes: those would leak the intended result into the classifier. Use the amount
as entered data; this pool does not require amount extraction from natural language.

## Sampling for demos

For a quick categorization demo, choose 15–25 distinct rows without replacement.
Use clear examples first, then a few ambiguous ones to show correction behavior.
The DEMO button uses random sampling for everyday spending and a fixed pet-care
scenario for Other. It does not call
Jev or Ollama; it creates pre-categorized entries using the clear fixture labels.

For a monthly review demo, construct a coherent scenario rather than sampling the
entire pool uniformly: include at most one rent payment, suitable monthly bills,
and repeated daily purchases. The multiple rent/bill examples are alternatives,
not obligations belonging to one person. Dates are deliberately omitted; assign
selected entries to the chosen demo month when importing them.

Useful future scenarios:

- Delivery and coffee spending concentrated within Eating Out, supporting a split.
- Repeated pet-care purchases in Other, supporting a candidate category.
- Education/health expenses in Other, illustrating distinct useful spending areas.
- One large household purchase, which should not establish a recurring habit.
- Vague merchant-only purchases, which should not justify confident new categories.

Sampling alone does not guarantee overspending or underspending. Calculate scenario
totals against the chosen demo budgets before presenting a monthly report.

## DEMO button behavior

A small ghost-style DEMO button sits beside the daily-plan note on Daily Purchases.
It samples a full previous calendar month (up to 38 purchases) and the current
month through today (random daily-spending counts scaled by elapsed days). This keeps the
current dashboard populated while providing a completed month for the review
function. It does not change the app clock or create future-dated purchases.

Sampling uses the existing seven category IDs, skipping IDs absent from the shared
list. Other is required; loading fails visibly if it is absent. It uses only clear, single-category fixtures. Renaming an existing category
keeps its ID and therefore still works. The preassigned fixture labels are demo
conveniences, not live classification results or learned classifications.

A full month samples 1 rent, 3 utilities, 8 groceries, 12 dining, 4 transport,
2 entertainment entries, without replacement within a category/month.
`monthly-review-purchases.json` supplies all 8 Other entries on every load in the
previous calendar month only, replacing random Other sampling. These total $255 and explicitly
describe a recurring **Pet Care** theme: dog food, weekly walking, grooming,
hygiene supplies, and flea prevention. They are spread deterministically across
the previous month so the monthly review includes the entire theme. No themed
purchases are added to the current month.

The fixed evidence makes a Pet Care suggestion easier for the monthly review to
identify, but the review still uses the real model and validation pipeline. It
does not force a proposal, bypass model failures, or guarantee a recommendation.
Use a category setup without an existing Pet Care category to demonstrate adding
one; after accepting that category, another equivalent suggestion is inappropriate.

Generated entries use the normal Transaction fields and a `generated-demo:` ID
prefix. Pressing DEMO again replaces only entries with that prefix, preventing
repeated clicks from stacking random months. Existing manual entries (and any old
starter demo entries already saved by previous app versions) are preserved. No
source flag or special monthly-analysis filtering is introduced.

Fresh installations start with no purchases, goals, recommendations, or income.
Only notification/automation preferences have defaults. Existing saved data is not
migrated or removed. Shared backend categories and their budgets remain available. The existing Reset app action clears purchases and returns
to setup, including manually entered ones, so it is not required to load a demo.
