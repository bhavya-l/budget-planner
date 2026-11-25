# What-if project demo

These intentional fixtures contain fictional data. Each launcher run creates a
new temporary SQLite database. Use a **separate browser profile**: seeding its
local storage replaces that profile's local setup/history. Never paste fixtures
into your normal app profile or point this demo at a shared team backend.
Existing `.env` files, credentials, and user databases are not edited.

## Start an isolated run

From the repository root, in PowerShell, with existing dependencies installed:

```powershell
# Terminal 1: local Ollama must already be running with this model installed.
backend/.venv/Scripts/python.exe demo/what-if/serve.py --llm live --model llama3.2:3b
```

Use `ollama list` to check installed models. The launcher inherits the existing
backend Ollama URL/context configuration and sets only its own process's model,
enabled flag, and demo CORS origins. The default port is 8019. Stop with Ctrl+C;
restart for a fresh scenario/database. Its initial category revision is 2.

```powershell
# Terminal 2: process-local URLs; bypass the normal API-sync prestart hook.
$env:EXPO_PUBLIC_CATEGORIES_URL='http://127.0.0.1:8019/api/categories'
$env:EXPO_PUBLIC_RECOMMENDATIONS_URL='http://127.0.0.1:8019/api/recommendations'
$env:EXPO_PUBLIC_CLASSIFICATION_URL=''
node node_modules/expo/bin/cli start --web --port 8089
```

Open `http://localhost:8089` in a dedicated Chrome profile. In terminal 3, generate
the seed command for the scenario, then copy the printed JavaScript into that
profile's browser developer console. Chrome may require manually enabling paste.
This intentionally replaces only that isolated profile's local app data and
navigates to What-if. It never makes an API save.

```powershell
backend/.venv/Scripts/python.exe demo/what-if/build_snapshot.py --scenario increase --format console
```

Scenario choices are `increase`, `protected`, and `unreachable`. Restart the demo
backend and reseed the isolated browser between scenarios, especially after
saving. Do not reuse stale revision-2 seeds after a save without restarting the
backend. Reload itself must preserve an adopted plan; it must not reseed it.
Scenario controls are deliberately **not persisted by the fixture**: set the
temporary preferences described below in the screen before generating.

## Five-step wizard

1. **Preferences:** income and target are read-only. Open one category accordion,
   choose Increase/Reduce/Protect, and select Done. Only Increase reveals an
   amount field. Default follows setup preferences; Reset to default removes a
   temporary override. Skip preferences is available when no overrides exist.
2. **Choose:** select a generated plan. Plan summaries and AI/standard provenance
   appear here; select Compare selected plan to continue.
3. **Compare:** one financial summary and expandable category changes, evidence,
   limitations, and original setup. Customize this plan continues to a draft;
   Skip customization · Review proposal reviews the unedited proposal.
4. **Customize:** edit an independent draft. Editing options and Rebalance or
   reset draft progressively reveal additional controls. Review draft continues.
5. **Review and follow:** review category changes, acknowledge any shortfall,
   then select Follow this plan to save. The shared-backend notice remains here.
   After a confirmed save, Return to home opens the dashboard with updated
   budgets. Navigation is unavailable while saving or until a failed local-cache
   write has been retried successfully.

The five-segment progress indicator and bottom navigation remain visible. Back
preserves preferences, selected plans, draft amounts, and locks. Returning from
Preferences with Continue to plans reuses the previous results; editing a
preference invalidates obsolete proposals/drafts and requires explicit generation.
Temporary choices never overwrite setup preferences. The native app/browser back
navigation still exits the route; use the wizard's Back control to revisit steps.

Current layout references: [mobile preferences](screenshots/wizard-preferences-mobile.png),
[mobile comparison](screenshots/wizard-compare-mobile.png),
[desktop comparison](screenshots/wizard-compare-desktop.png), and
[mobile review](screenshots/wizard-review-mobile.png).

## Exact starting data

All amounts below are USD; internal amounts are integer cents. Monthly take-home
income is **$3,000**. Allocated spending is **$2,700**, planned savings **$300**.
Setup savings reductions are already reflected in these budgets.

| Category ID | Name | Budget | Classification | Recurring |
|---|---|---:|---|---|
| rent | Housing | $1,500 | Fixed | Yes |
| groceries | Groceries | $400 | Flexible | No |
| dining | Eating Out | $300 | Flexible | No |
| shopping | Shopping | $200 | Flexible | No |
| fun | Entertainment | $150 | Flexible | No |
| other | Other | $150 | Flexible | No |

Setup preferences explicitly prioritize Shopping (recorded contribution $100)
and Entertainment ($50). These are soft priorities, not rankings, new cuts, or
permission for unlimited reductions. Other categories have no explicit setup
preference. Original setup is captured separately with these same allocations.

The fixture creates **three preceding complete calendar months** of confirmed,
known-category purchases: two transactions per flexible category per month, on
the 7th and 21st at local noon. Each month totals Groceries $350, Eating Out $280,
Shopping $180, Entertainment $120, Other $100. There are 30 transactions total,
no refunds/unconfirmed entries, and no current partial-month entries. Housing
has no recorded purchases but remains fixed. Dates are generated relative to
capture time in America/Chicago. History completeness is explicitly unknown;
the fixture does not prove a complete spending record.

`scenarios.json` is the source of exact values. `build_snapshot.py --format
snapshot` prints a complete read-only API request, and `--format storage` prints
the local fixture payload. `--as-of 2026-11-25T18:00:00Z` makes dates reproducible.

## Three scenarios

1. **Fund an increase.** Seed `increase`. Savings target $300. Edit preferences:
   Eating Out → Increase → **50.00**. Generate. Under the default Python policy,
   Priorities first allocates Housing $1,500, Groceries $392.50, Eating Out $350,
   Shopping $180, Entertainment $135, Other $142.50. Planned savings stay $300;
   $50/$50 of the increase is funded. Balanced adjustments cuts each of the four
   donors by $12.50. Smaller first step funds $10 by reducing Shopping by $10;
   the remaining **$40 increase** is unfulfilled, while the savings target is met.
   Three distinct plans are expected. Compare, customize an exact-cent amount,
   review, confirm, reload, and expand current/original allocations to show the
   saved current plan changed while original setup stayed unchanged.

2. **Protect a category.** Seed `protected`. Income/target/start budgets unchanged.
   Set Eating Out → Increase → **50.00**, and Groceries → **Protect**. Generate.
   Priorities first keeps Groceries $400 and Housing $1,500, raises Eating Out to
   $350, and reduces Shopping to $180, Entertainment to $135, Other to $135.
   Planned savings stay $300. Balanced duplicates this result and is suppressed:
   expect two distinct options, including the smaller $10 increase. Customize:
   Groceries is read-only and cannot be unlocked. Edit a different category,
   rebalance, review and follow; Groceries must remain $400 throughout and after
   reload. Temporary draft locks on other categories also survive rebalancing,
   but do not become setup preferences.

3. **Unreachable target.** Seed `unreachable`. Income/budgets/history unchanged;
   the saved target for this fictional setup is **$1,500**, with no scenario
   overrides. Generate. Maximum default bounded reductions total **$120**;
   Priorities first gives planned savings **$420**, leaving **$1,080 short**.
   Its flexible budgets are $360/$270/$180/$135/$135 respectively. Smaller first
   step saves $310, leaving $1,190 short. Duplicate balanced output is suppressed.
   No allocation is forced to zero. Rebalancing must preserve locks/manual edits
   and honestly show any remaining gap. Review must require shortfall
   acknowledgment before confirmation. Do not change the real user's target.

These expectations assume the included default policy, not a custom
`WHAT_IF_POLICY`. Proposed savings are budget arithmetic, not actual savings,
forecasts, or proof that reductions are affordable. No personal-goal contributions
are made. Category saves affect every client of this isolated backend.

## Genuine AI and fallback

For genuine output, use `--llm live` with an installed model. Generate explicitly;
wait for the request to finish. Look for **AI explanations** in Choose a plan,
then continue to Compare and expand **Category changes and evidence** to see
grounded explanations, practical suggestions, and tradeoffs. A **Closest to your
preferences** label is a supported comparison among the
returned options, not a universal best plan. Exact wording/selected suggestions
may vary. The model selects approved catalog statements; it cannot write amounts
or change plans. Financial statements always use verified Python results.

For predictable fallback without stopping anyone's Ollama server, restart the
isolated backend with `--llm fallback`, reseed, and Generate. Expect **Standard
explanations · AI unavailable**. `narrative.source` is `fallback`
and `fallbackReason` is `disabled`. To exercise an actually unavailable model,
use `--llm live --model what-if-demo-model-not-installed`; expect safe provider
fallback, never fake AI wording. Timeout uses `WHAT_IF_LLM_TIMEOUT_SECONDS`
(default 90, maximum 180); a very short process-local value can demonstrate it.
No environment file edits are needed.

Selection, draft edits, locks, rebalancing, review, saving, recovery, and reload
make no What-if LLM calls. **Retry AI explanations** is an explicit new generation
and therefore discards previous unsaved proposals/drafts. After customization,
proposal explanations are labeled reference information for the original plan.

## Validation performed

Desktop Chrome at 1440×1000 and a 390×844 mobile-sized viewport were inspected.
The genuine Ollama HTTP/UI flow and deliberate fallback were exercised against
temporary category databases and an isolated browser profile. Verification also
covered invalid/cent-level draft amounts, fixed/protected budgets, temporary
locks, bounded rebalancing, per-plan drafts, shortfall acknowledgment, atomic
save/reload, original-snapshot preservation, outdated requests, HTTP retry,
revision conflicts, duplicate confirmation, committed-but-lost responses, and
confirmed backend saves with a failed local cache followed by local-only retry.
Backend fault injection covered timeout, provider failure, malformed output,
unknown evidence, unsupported claims, contradictory matches, and required limited
history wording. Frontend response validation, pure recovery checks, TypeScript
typecheck, backend compilation, and dependency checks were also run.

Temporary verification scripts/data are removed after checks. These fixtures and
selected screenshots are intentional demo materials. Headless Chrome is a real
browser check; native Android/iOS devices and external shared-team deployment
are not covered. Local model speed and availability depend on the demo machine.

Reference screenshots: [AI desktop](screenshots/ai-desktop.png),
[AI mobile](screenshots/ai-mobile.png),
[unreachable target](screenshots/unreachable-desktop.png), and
[shortfall review on mobile](screenshots/review-mobile.png).
