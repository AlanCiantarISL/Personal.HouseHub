# HouseHub review — 29 November 2026

The foundation is already modern: ASP.NET Core 10, EF Core/SQLite, React 19, strict TypeScript, TanStack Query, lazy-loaded pages and an installable web app. The next gains should come from joining up household workflows and making saves dependable. A framework rewrite would add little value here.

## Changes completed in src

- Removed both OurGroceries and Splitwise adapters, options, service registrations, API routes, environment-key mappings, frontend clients, integration-specific tests, API contracts and Settings entries.
- Expenses now uses HouseHub's existing shared server records exclusively. It retains adding, deleting, payer/date/category recording and monthly summaries. Currency filtering keeps different currencies out of the same total. Save messages now wait for persistence to complete, and failures remain visible.
- Kept HouseHub's shopping lists, store destinations and aisle layouts, barcode scanner, catalogue, stock handoff and purchase undo. These already provide a substantial starting point for native shopping.
- Kept inventory, existing expenses, imported product photos and legacy aisle-name parsing. No live household database or attachment data was deleted. Old integration metadata in stored JSON is inert and is not bulk-rewritten.
- Set the default Parent Mode session to **60 minutes**, retaining PIN entry and manual locking. The browser already uses the expiry returned by the API. Settings now displays the actual configured timeout; its previous editable value was stored separately and did not control real sessions. Server configuration remains the source for the timeout (`ParentMode:SessionMinutes`, or `ParentMode__SessionMinutes` in environment variables).
- The changes require the usual rebuild/restart of the running installation. An existing unlocked browser session retains its old expiry; lock and unlock once after restarting to obtain a new one-hour session.

## Recommended order

| Priority | Work | Why it matters |
| --- | --- | --- |
| 1 | Reliable save feedback throughout the app | A failed shopping change must be visible before someone leaves the aisle. |
| 2 | Reliable shopping away from home | The portable list needs authenticated, secure access to the household server from a phone in a shop. |
| 3 | Native finance records | Build transactions, categories, recurring bills and budgets on clear server-owned records. |
| 4 | Shared notifications and live updates | Reduce polling delays, missed reminders and repeated checking. |
| 5 | Connected recipes, inventory and shopping | Plan a meal, see what is available, buy what is missing and update stock once. |
| 6 | Receipt and document capture | One reviewed scan can populate an expense, warranty and purchase history. |

## Findings that should come before larger features

### Save feedback and simultaneous edits

`use-shared-household-state.ts` provides optimistic updates, revision checks and one conflict retry. This is useful existing infrastructure. Many pages announce success immediately after calling its void `setValue`, before the API accepts the change. Shopping does not render `saveError`; Pet also does not use it. The AppShell text says "Household data synced" unconditionally.

Introduce a shared, truthful saving/saved/failed indicator and a reusable awaited save action. Keep a failed form open with its contents intact. Show the last successful sync time. Expenses has been corrected in this pass; apply the same behavior to Shopping, Inventory, Upkeep, Notes, Kids and the dashboard quick actions.

Whole-document JSON writes are manageable for the current household. For shopping and finance, introduce small server commands such as add item, record purchase and add transaction. Require a revision when replacing an existing document. Use an idempotency key for purchase/expense commands so a retry cannot charge stock or record spending twice.

### Parent Mode that fits daily use

The requested one-hour session is the immediate fix. Keep everyday actions such as scanning, checking off purchases and adjusting quantities quick. Reserve extra protection for deleting records, approvals and system settings.

Some modules enforce Parent Mode only in React: `/api/household-data/{key}` accepts writes without validating a parent token. If destructive or financial changes are intended to be protected, apply that policy on the server as well, without adding PIN prompts to ordinary shopping actions. A later pass should also align browser expiry with server renewal; currently the browser uses the original session expiry while the server renews validated tokens.

### Household dates and profiles

Dashboard and attention services use the host's local time; multiple client paths use UTC date slicing, while Settings offers a separate household time zone. Use one household clock for today, this week, expiry and month boundaries. Add a midnight regression check using Europe/Malta.

Family identity is spread across calendar mappings, avatar choices, note authors and other constants. Add one server-backed family profile list and reuse its IDs, names, colours and pictures. Selection of a child or store should normally be a device preference; `selectedKidId` currently lives in shared Kids data and can change another device's view.

### Recovery and operational confidence

The current backup instructions require stopping the API and copying App_Data. Add scheduled consistent SQLite backups including uploads and encryption keys, retention, last-success status and a restore check. Keep one off-device copy.

`AttentionFeedService` starts two EF queries on the same scoped DbContext. Sequentially await those queries or give independent work separate contexts; EF does not support overlapping operations on one context. Also let individual dashboard panels fail independently rather than turning an unrelated module failure into a full dashboard error.

## Review by area

| Area | Current foundation | Most useful improvement |
| --- | --- | --- |
| Home | Family agenda, kitchen check, attention feed, quick actions | Personalise kitchen favourites; show due bills, shopping progress and actionable reminders with source timestamps. |
| Calendar | Google-owned events, calendar mappings, day/range views, creation | Consistent household time zone; faster add-event flow with retained drafts and clear source/freshness. |
| Shopping | Store/aisle ordering, scanner, wanted and bought items, purchase undo | Secure phone access away from home; obvious failed saves; shopping sessions and a final review before applying purchases to stock. |
| Inventory | Counts, thresholds, categories, product photos and barcode lookup | Batch/expiry quantities, partial packs, consumption history and better handling of multiple purchases with different expiry dates. |
| Recipes | Recipe box, manually noted missing ingredients and a weekly picker | Structured ingredient quantities linked to inventory; a dated meal plan; calculate missing ingredients instead of maintaining `missing` manually. |
| Expenses | Native shared list and category/month totals | Typed server records with decimal amounts, payer/splits, recurring bills, category budgets, receipt attachment, editing, export and reversible deletion. Start with EUR. |
| Medicine | Expiry, stock state, photos, prescriptions and instructions | Household-configured reminders and dose-history recording; keep availability tracking separate from any clinical advice. |
| Kids and chores | Missions, approvals, stars and rewards | Separate device selection from shared records; clear pending approvals and a small audit trail for earned/redeemed stars. |
| Pet | Profiles, records, recurring reminders and attachments | A joined timeline for appointments, care tasks and uploaded invoices, with configurable reminders. |
| House and Energy | Home Assistant signals and live power flow | Selected alerts and short trends sourced from Home Assistant; show stale readings and confirm control outcomes. |
| Upkeep | Recurrence, last completion and due-state summaries | Work history, service cost, photos and links to the affected appliance/warranty. |
| Warranties | Coverage and supporting files | Receipt capture, end-of-coverage reminders and links to maintenance/service records. |
| Vehicle | Service records, reminders, attachments and live vehicle summary | Ownership costs linked to finance, service history, and configurable VRT/insurance dates. |
| Notes | Shared board, pinning, filtering and authors | Turn a note into a shopping item, task or calendar draft; undo deletion. |
| Search | Module and household-record providers | Add Shopping as a module result, improve result ranking and search relevant attachment metadata. |
| Settings | Household preferences, integration health and store/category maintenance | Unified profiles, real sync/backup health and a clear display of server-controlled settings. |

## Practical features for a 2026 household app

1. **Live household updates.** SignalR or server-sent events can invalidate relevant query caches after a change. Keep the current HTTP reads/writes and a modest polling fallback; a household app does not need an event bus.
2. **Opt-in reminders.** One household reminder service can cover appointments, upkeep, low stock and bills, with quiet hours and per-device preferences. Home Screen web apps on iPhone/iPad support Web Push with user permission. This requires the relevant secure hosting and push infrastructure.
3. **Better installable-app behavior.** Add shortcuts for Shopping, Scan and Add expense, a clear update-available flow, keyboard/accessibility review and an optional keep-screen-awake control for shopping and recipes. Wake Lock requires a secure context and graceful fallback. Keep portrait/landscape responsive rather than forcing one orientation.
4. **Reviewed receipt capture.** Photograph a receipt, extract merchant/date/total, let the user correct it, then save. Offer links to warranty and inventory records. This is a useful bounded AI/OCR workflow because the proposed changes remain reviewable.
5. **Natural-language quick entry.** "Add milk and six eggs" or "spent €42.50 at PAMA" can create editable drafts. Keep the structured screens and barcode path available. Any cloud processing of private documents should be an explicit product choice; no AI service was added here.

The current service worker caches the interface and assets, excludes API/uploads, and immediately activates a new worker. Improve update handling so an open form is not disrupted and old assets remain available during a deployment transition. Preserve the existing rule that local records work when the internet is down but the home server is reachable. The app currently has no offline record database or offline write queue; a cached interface alone will not provide a usable list when the phone cannot reach home. Choose secure remote connectivity first, with an optional explicitly stale read-only snapshot if needed.

## Dependencies and delivery

Keep .NET 10 LTS and the existing React/TypeScript stack. Review patch updates, lockfile changes and vulnerability reports in a separate controlled pass; no package versions were changed here. The larger delivery gap is browser-level workflow coverage: add a few end-to-end checks for scanning/purchase undo, failed saves, two-device conflicts and Parent Mode expiry, alongside the existing unit tests.

Authoritative references checked for the feature recommendations:

- [.NET support policy](https://dotnet.microsoft.com/en-us/platform/support/policy/dotnet-core)
- [WebKit: Web Push for Home Screen apps](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
- [MDN: Screen Wake Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API)

## Repository boundary and cleanup

Only `src` is writable in this session. The root deployment files, project rules, documentation and original backend test files are outside that boundary. `HouseHub.RepositoryCleanup.patch` contains the remaining changes for 13 files: remove obsolete environment/Compose entries and setup guides, revise the ownership rules and README, delete five obsolete integration test files, and add the focused regression tests.

From the HouseHub root, review/apply with:

```powershell
git apply --check src/HouseHub.RepositoryCleanup.patch
git apply src/HouseHub.RepositoryCleanup.patch
```

The check passed against the current root files. Private `.env` values are absent from the patch. Their old integration entries are now unused; remove them separately when editing deployment secrets. Existing imported images remain served so inventory photos keep their URLs.

## Validation

- Frontend production build: passed after integration removal and again after the session change.
- Frontend unit tests: 152 passed across 24 files after integration removal.
- API Release build: passed with no warnings or errors after the removal; the updated API and backend tests also compiled after the timeout change.
- Three focused backend regression methods executed directly: valid after 59 minutes, expired at 60 minutes, incorrect PIN rejected, manual locking revokes the session, removed integration routes are absent, settings report 60 minutes, and settings changes still require a valid parent session. All passed. This direct invocation bypassed the blocked VSTest testhost; it is not a full backend-suite result.
- Standard backend test execution: blocked by the environment; VSTest could not connect to its testhost and aborted. Obsolete integration tests were omitted in an isolated source copy for the attempt, matching the cleanup patch.
- Browser preview: the isolated local preview could not be reached from the browser environment. No claim of visual inspection or Samsung/iPad device testing is made.
- Original household database and uploads: preserved. An isolated database copy was used for the preview attempt.
