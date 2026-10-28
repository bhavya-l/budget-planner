# In-app notifications

Implemented on the `notification` branch, following the Phase 2 report's discussion
of relevance, importance, notification fatigue, respectful explanations, preferences,
and user approval. The report is design context; its template prompts are not
implementation instructions. The 80% threshold is a configurable prototype choice.

## Behavior

- The Home bell displays an unread badge. It opens a dropdown on wide screens and
  a bottom panel on narrow screens. The existing Alerts tab shares the same list.
- Each alert includes its context, creation timestamp, a review action and a
  separate dismissal control. Opening marks it read and opens its category or
  recommendation. Merely opening the bell does not mark alerts read.
- Limit alerts use the current local calendar month's transaction totals, matching
  Home and category detail totals. Prior months and future transactions are
  excluded; refunds reduce spending. Zero budgets do not produce percentage alerts.
- The stable limit ID contains category and month. Threshold changes, budget edits,
  rerenders and spending updates update the existing alert rather than creating
  another interruption. Dismissed records remain as tombstones, including after
  conditions resolve and recur within that month. A new month can create a new alert.
- Reconciliation runs on store actions, once per minute while mounted, and when the
  app becomes active. Stale or disabled alerts leave the visible list immediately.
  Alerts at/over budget sort before approaching-limit alerts, then suggestions.
- Alerts never dispatch budget mutations. Existing recommendation detail shows
  explanation/evidence and before/after amounts; applying requires its explicit
  **Apply this change** action, or **Apply plan** in What-if.

## Persistence and integration boundaries

The inspected project had no persistence or accounts. `persistence.ts` adds
AsyncStorage under `budget-planner:local-demo:v1`, retaining the budget/transaction
snapshot together with preferences and notification states so reloads stay
consistent. Hydration completes before rendering the app or saving; writes are
serialized. Storage failures are shown and do not silently overwrite unreadable
saved data. This is device/browser-local prototype storage, not account-backed
storage or cross-device sync. When accounts arrive, replace the namespace with the
authenticated user ID and switch/clear in-memory state on account changes.

The backend currently exposes classification and categories only. Transaction
entry classifies a draft but does not save transactions. Alerts use the existing
shared store's transactions and budgets (currently demo seeds); they do not treat
unsaved classification results as purchases. Future transaction integration should
dispatch `UPSERT_TRANSACTION` / `DELETE_TRANSACTION`, or hydrate a current snapshot.
Existing category correction and What-if budget updates already reconcile alerts.

No spending-analysis or recommendation service exists. Seed recommendations contain
unsupported multi-month claims and deliberately do not generate notifications.
Existing Insights demo cards remain unchanged. The integration point is
`SET_RECOMMENDATIONS`: supply existing `Recommendation` objects with stable IDs,
real explanations/evidence, current status and `notificationKind: 'recommendation'`
or `'habit'` only after the backend has verified adequate history and relevance.
Refresh/revoke these results when their evidence becomes stale. The evaluator
respects the relevant preference and removes alerts when a suggestion closes or
disappears. It does not fabricate history or run an invented change detector.
Weekly summaries, email and device push are not implemented.

## Verification

Run:

```sh
npm run typecheck
node --test tests/notifications.cjs
npx expo export --platform web
```

The seven automated tests cover exact threshold crossing, repeat reconciliation,
read/dismissed state round trips, queued storage writes/reload (mocking the native
storage boundary), preferences, transaction correction/deletion, budget changes,
month rollover, refunds, missing history, verified recommendation integration and
rendered action handlers for navigation/dismissal without changing budgets.
TypeScript and the Expo web export pass. Browser/native visual interaction and
screen-reader behavior still need manual verification; tests mock platform/router
boundaries and do not claim an end-to-end device test.

## Demonstration

1. Run `npm run web` and finish onboarding if shown. On the current demo data,
   Rent may already show a limit alert because the recurring payment uses its plan.
2. In What-if, set Eating Out's plan to $100 and explicitly choose **Apply plan**.
   With the October 26 demo transactions, spending is $88.25 and crosses 80%.
   For other dates, choose a flexible category whose monthly spending is visible
   and set its plan slightly above that amount.
3. Return Home, open the bell, and choose **Review category**. Confirm the total
   matches and the unread badge decreases. Reload: it stays read.
4. Dismiss that alert and reload: it stays dismissed. Increase and lower the plan
   again: the dismissal still holds for that category/month.
5. For an undismissed alert, increase its plan until spending is below 80% and
   apply. The stale alert disappears. Changing only a draft does not resolve it.
6. Use **Notification preferences** or the Alerts tab to disable limit alerts or
   adjust the threshold. Reload to confirm preferences persist. Review the empty
   state after disabling supported types or dismissing active alerts.
7. Open a demo Insights suggestion to demonstrate the existing explanation and
   before/after preview. Its budget stays unchanged until explicit approval.

Reset app restores demo state and resets notification preferences and tombstones.

## Home suggestions integration

The Home **Suggestion for you** section now shares the bell's active alerts and
read/dismissed state. It shows up to two important alerts, with **Review category**
and, for flexible categories, **Explore budget options** opening What-if focused
on that category. Opening either marks the same notification read; dismissing it
removes it from both Home and the bell. Empty/disabled/resolved alerts stay quiet.

When an active verified recommendation affects the alerted category, Home offers
**Review related suggestion**, opening the existing explanation and before/after
preview and marking both linked alerts read. That recommendation is grouped with
the limit alert instead of occupying a second alert card. The original first open
recommendation card remains visible alongside notification alerts, including the
existing demo suggestions. Demo suggestions still do not generate notification
claims. **View all suggestions** opens the existing Insights screen. All budget
changes still require explicit approval. When a recommendation is shown without
active alerts, Home does not add an unnecessary empty notification card.

The notification branch was fast-forwarded to GitHub `origin/main` at `4fd8e4e`
before this addition, preserving uncommitted work. Two additional tests cover Home
selection/grouping and action handlers, bringing the suite to nine tests.

### Compact Home preview

Home now presents suggestions and alerts in a single compact card with manual
previous/next controls and an item count. All open recommendations, including the
earlier demo suggestions, remain browsable alongside active alerts; an alert for
the same recommendation is combined with its card. Titles and explanations show
up to two lines each, with full details available through the review action.
Read and dismissal actions still use the shared notification state. Dismissing a
recommendation's notification does not dismiss the recommendation itself.
The footer links to the complete Insights and Alerts screens. There is no automatic
rotation, and adding items does not add more cards to the Home page.
