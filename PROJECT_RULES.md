# House Hub project rules

These rules preserve the decisions made before implementation and apply to future AI-assisted work.

## Product

- House Hub reduces the cognitive load of running this family.
- Home is calm and summarises what matters now; modules explain and manage details.
- The household iPad is an appliance. The household overview requires no login. Show only cabinet counts there, never medicine names or instructions.
- Protected changes and medicine records, including uploads, use temporary Parent Mode.
- Google Calendar owns events and Home Assistant owns automation. House Hub owns its shared shopping list and inventory.
- House Hub is the source of truth for maintenance and upkeep data. External services may receive reminders or one-way exports, but must not own or two-way-sync those records.
- Avoid duplicate entry. If trustworthy data already exists elsewhere, present it rather than maintaining a second copy.
- Core local features must remain available when the internet is down. External integrations should show stale or unavailable states; do not build a browser-side offline write queue.
- House Hub-owned records must persist through the server and remain shared across household devices. Browser storage is limited to transient UI preferences.

## Architecture

- Backend: ASP.NET Core 10, C#, EF Core, SQLite.
- Frontend: React 19, strict TypeScript, Vite, TanStack Query, Motion.
- Styling: use the shared family tokens in `src/househub.client/src/styles/family.css`, local DM Sans and Fraunces fonts, and the original household illustrations. Keep phone actions thumb-friendly and test both iPad orientations. Do not introduce Tailwind.
- Production: the ASP.NET Core service serves the compiled frontend from one origin. Docker must work on amd64 and arm64.
- EF Core is the data access abstraction. Do not add generic repositories.
- Keep integration providers behind small interfaces, but do not add an event bus or speculative framework.
- Build for one household. Do not add multi-tenancy or `householdId` to every record.

## Implementation discipline

- Keep feature code close to its feature and prefer straightforward, readable services.
- Name private methods using camelCase.
- Do not expose EF entities as API responses.
- Apply every database schema change through a migration.
- Do not introduce new hardcoded family members, colours, integration entity IDs, or notification rules. The current fixed family-profile presentation must move to server-backed configuration in a later data pass.
- Do not log PINs, OAuth tokens, medicine instructions, document contents, or request/response bodies containing private household data.
- Respect reduced-motion preferences and preserve large touch targets.
- Do not present an integration or write as working until it is real.
- Run backend tests, frontend tests, and both production builds after meaningful changes.
