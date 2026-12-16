# House Hub

House Hub puts the family calendar, shopping, cupboard stock, medicine and household jobs on a kitchen iPad and the phones that go out with you. One ASP.NET Core app serves the interface and stores shared data in SQLite. The home screen shows a short agenda and counts; it never lists cabinet contents or personal instructions.

## First look

For a safe trial on Home Assistant Green, see [Green preview and rollback](home-assistant/PREVIEW.md). From the repository root, `pwsh ./home-assistant/Build-Package.ps1 -Preview` creates a **separate** preview package; it does not install anything. Use its own test PIN, storage, port and (if needed) separate Tailscale identity. Never point a preview at the live database or run the ordinary upgrade script to try it. Match the Green’s time zone and household settings (e.g. `Europe/Malta`), then check that dates on the phone and iPad agree around midnight.

- **On the wall:** use the four shortcuts for a grocery, event, expense or Home Assistant control. **Kitchen** opens a quick stock check; a single change can be undone. No grocery names appear there until you open it.
- **At the shop:** choose the shop, follow its aisle order, scan or type a barcode and explicitly confirm the quantity. The basket records what you actually took. No second checkout is needed.
- **For parents:** the Medicine tile shows how many packs need review. Unlock to check dates, stock, pictures or recorded notes. Lock again when you finish.
- **Between devices:** each visible screen checks a small change cursor every three seconds. It refreshes affected records after a change, on returning to the app or when the connection recovers. If the server cannot confirm a save, check the latest list or basket before repeating it. Nothing queues offline.

## What is implemented

- ASP.NET Core 10 API, EF Core, SQLite migrations, Data Protection, health checks and server-side integration credentials.
- React 19, strict TypeScript, Vite, TanStack Query, Motion, reusable cards/overlays/toasts and an iPad-first responsive layout.
- No-login household overview. Protected changes and viewing the medicine cabinet require temporary Parent Mode. Keep the service on a trusted network or restricted private tailnet, not the public internet.
- An illustrated, time-aware Home dashboard with summaries from the selected household calendars, direct quick entry, stock checks and maintenance reminders.
- Live Home Assistant weather and seven-day forecast, household energy, home/phone/tablet batteries, appliance status and selected AC/vacuum quick controls.
- An Audi Q4 placeholder and climate-command seam that remain honest while the upstream Audi integration is unavailable.
- Calendar day, week and month views. Google Calendar remains the source of truth, while House Hub can create a simple event directly in a selected writable Google calendar.
- Medicine records in SQLite with structured recipients, reason, expiry handling, camera/file capture, doctor instructions and image/PDF prescription attachments.
- Shared, server-persistent Inventory, Chores, Kids/Star Quest, Recipes and meal plan, Expenses, Upkeep, Warranty, Vehicle, Notes and Pet care.
- Inventory barcode scanning with local duplicate detection, review-before-save product lookup, manual number entry and safely cached product photos.
- Shopping that starts from Inventory. Find an existing product, create a missing one or open a shop's walking order directly.
- Review a scan or tap a product to stock the amount bought, with a matching basket receipt and Undo. Unbought quantities stay on the list.
- An aisle browser grouped by each store's layout, including legacy PAMA placements.
- Automatic restocking: when a product's stock drops to its warn level, it is added to the shopping list on the spot.
- Warranty and Pet attachments stored beside the household database; Medicine and imported images use the same server data area.
- Shared household Lists and Expenses, stored by House Hub.
- Medicine cabinet review for low stock and expiry, with an optional, explicitly shared pharmacy reminder.
- Search across supported shared household modules. Search for medicines separately inside the unlocked cabinet.
- PWA manifest, House Hub home-screen icon and production service worker that caches only the app shell.
- One-origin Docker build for amd64 or arm64, plus frontend and backend tests.

Use the sidebar on larger displays or **All pages** on a phone. An in-store trip keeps the menu accessible, even while the normal tab bar is hidden.

### Shopping and store layouts

In **Shopping**, type a few words to search the existing Inventory by name, brand, size or barcode before creating a product. A new product starts at zero stock. Adjust the planned quantity with the minus and plus buttons. Adding to the list never counts as buying.

Each store owns an ordered list of aisles, editable in the shop view or under **Settings → Shops and aisles** with Parent Mode. That list mixes numbered aisles with named sections that have no number, such as Frozen, Baby or Health, and the whole thing is sortable, so Health can sit first and Frozen last no matter how the numbers run. Generating a range like “aisles 1 to 45” skips numbers the store already has, so it is safe to run again.

Pick a store directly. On a phone the store view drops the household readings and tab bar. Use the menu for any other page or Back to return to the shared list.

**To buy** follows the walking order, with unplaced products under **Other**. **Aisles** shows all the products you can buy there. **Basket** contains purchases and lets you undo a mistake. Pharmacy and Homemate use plain lists without an aisle browser.

Opening an item's options in a shop shows its photo, brand, pack size and current stock at home, which is what tells four similar packets apart on a shelf. Tapping the photo fills the screen with it; tapping again, or pressing Escape, closes it. Photos are stored on the item itself, downscaled in the browser, so anyone can take one in a shop without Parent Mode.

**Scan product** checks Inventory first. If three cartons are on the list and one is in the fridge, confirming **Add 1** changes those numbers to two wanted and two in stock. **Add all 3** takes the full amount. You can also tap the item and enter the actual number plus an optional expiry date. Camera permission denied? Use **Enter barcode instead**.

The basket is not a second checkout. Stock changes with each confirmed purchase. **Undo** backs out the amount recorded on the receipt; **Finish trip → Clear receipts** removes the visible receipts without changing stock again. New receipts are scoped to their store. Older receipts without a store keep their previous visibility. If a save cannot be confirmed, check the basket and inventory before scanning again. No writes are queued offline.

### Automatic restocking

An item is added to Shopping when its stock first crosses into its warning level. A threshold of zero opts out. Undoing a purchase restores the original request rather than triggering another restock.

**Inventory → Review** lets you select the low products that still need a shopping entry. This avoids sweeping a long list of already-low or newly imported items into the next trip. **Check dates** surfaces products still in stock whose recorded date is past or within the next seven days.

Until you set up any aisles, PAMA's walking order comes from the aisle numbers already in Inventory. Editing a numbered PAMA placement also updates the older `pamaAisle` field. No real-world shop layout is assumed.

### Medicine cabinet

**Review** brings together low or finished stock and in-use packs with a recorded expiry or discard date due within 30 days or already past. The cabinet distinguishes the pack's printed expiry from an earlier recorded discard date. Search by strength, form or location to distinguish similar products. Parent Mode protects records, edits, images and prescription attachments. Locking clears the private query cache. The shared wall gets counts only. **Add to pharmacy list** previews the exact name and strength or form before sharing; it never copies the recipient, reason, instructions or attachments. The reminder does not alter the medicine record and buying it does not mark a dose or refill.

## Data ownership and persistence

| Area | Source of truth |
| --- | --- |
| Settings, Medicine and medicine attachments | House Hub SQLite and server uploads |
| Inventory, Chores, Kids, Recipes/meal plan, Upkeep, Warranty, Vehicle, Notes and Pet care | Shared House Hub documents in SQLite |
| Warranty and Pet documents/images | House Hub SQLite metadata and server uploads |
| Calendar events | Google Calendar; House Hub stores the encrypted connection and display mappings |
| Weather, energy, device/appliance status, quick controls and optional Audi data | Home Assistant |
| Expenses and Lists | Shared House Hub documents in SQLite |
| Shopping list, receipts, store placements and expiry | The shared House Hub `inventory` document; other screens refresh from the server |
| Shops, stores and their aisle layouts | The shared House Hub `shops` document |
| Bin collection round | House Hub client rule in `src/househub.client/src/lib/bin-day.ts` |

Every House Hub-owned record is shared across browsers and installed PWAs. Browser storage is used only for transient UI state; it is not a household data store.

See [Data, PWA and backups](docs/DATA_AND_BACKUPS.md) before moving hosts or restoring data.

## Run locally

Requirements: .NET SDK 10 and Node.js 22 or newer.

Open two PowerShell windows in this folder.

API:

```powershell
dotnet run --project src/HouseHub.Api
```

Frontend:

```powershell
Set-Location src/househub.client
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The development frontend forwards `/api` and `/uploads` to the API on port 5098. Vite listens on the local network too, so an iPad on the same Wi-Fi can open `http://YOUR-PC-LAN-IP:5173`; allow the Windows firewall prompt for the private network if one appears.

The API applies additive SQLite migrations when it starts. Restart it after backend or migration changes. `npm ci` is needed after a fresh checkout or dependency change, not on every start.

Set `HOUSEHUB_PARENT_PIN` in the ignored root `.env` file before using protected actions. House Hub deliberately has no shared default PIN.

### Local configuration

Copy the sections you need from `src/HouseHub.Api/appsettings.Local.example.json` into the ignored `src/HouseHub.Api/appsettings.Local.json`. This is the most convenient place for a private household installation to keep Home Assistant entity mappings.

The development API also reads the supported Google Calendar and Parent Mode entries from the ignored root `.env` file, so the same private values survive ordinary local restarts and Docker runs. .NET user-secrets remain an alternative.

Never commit or paste access tokens, passwords, OAuth client secrets or the Parent Mode PIN into tracked files.

If a setting is present in more than one place, real process/container environment variables and command-line values take priority. In Development, supported root `.env` entries take priority over `appsettings.Local.json`. Prefer keeping each private setting in only one place.

### iPad home-screen mode

Open House Hub in Safari and choose **Add to Home Screen**. It launches in landscape standalone mode with the House Hub icon. If an older generic icon remains, remove and re-add the shortcut because iPadOS caches PWA metadata aggressively.

The installed app and an ordinary browser use the same server data. Production builds cache the interface shell and static assets only; `/api` responses and `/uploads` are never cached as an offline database, and writes are never queued in the browser.

Inventory's live barcode camera requires a secure browser context. On an iPad or installed PWA, open and install House Hub from its private Tailscale `https://househub.…ts.net` address; a LAN address beginning with `http://` cannot access the live camera. Manual barcode entry remains available from either address. Medicine and attachment camera/file pickers continue to use the current device where supported.

See [Barcode scanning](docs/BARCODE_SCANNING.md) for the complete scan, lookup, privacy and fallback behavior.

## Run with Docker

For this PC installation, the easiest start or update command is:

```powershell
.\Start-HouseHub.ps1
```

Open [http://localhost:5173](http://localhost:5173) on this PC or `http://YOUR-PC-IP:5173` on the home network. The starter prints the current LAN address. Port 5173 deliberately remains available so the existing iPad PWA shortcut continues working; port 8080 serves the same production container.

The starter verifies Docker Desktop, creates the external `househub-household-data` volume when needed, includes the private Home Assistant override when present, builds the latest code and starts the container in the background. Treat that volume as live household data. Do not use the starter to launch a disposable preview.

To stop it manually:

```powershell
.\Stop-HouseHub.ps1
```

Docker uses `restart: unless-stopped`; enable **Start Docker Desktop when you sign in** in Docker Desktop settings so House Hub returns automatically after a PC restart.

For a new installation, create `.env` first:

```powershell
Copy-Item .env.example .env
# Edit the private values, then run:
.\Start-HouseHub.ps1
```

`appsettings.Local.json` is mounted read-only at runtime and is never copied into the image. Keep Google Calendar and Parent Mode deployment values in `.env`.

### Private access away from home

The Docker setup includes the official Tailscale container as a private HTTPS proxy. It does not open House Hub to the public internet and never enables Tailscale Funnel.

The first `.\Start-HouseHub.ps1` run prints a one-time Tailscale sign-in link. Open it and sign in. Then open the [Tailscale DNS settings](https://console.tailscale.com/admin/dns), find **HTTPS Certificates**, choose **Enable HTTPS**, and accept Tailscale's certificate-transparency notice. MagicDNS must remain enabled.

Rerun:

```powershell
.\Start-HouseHub.ps1 -NoBuild
```

The starter then prints the private `https://househub.…ts.net` address. Install Tailscale on each phone or iPad that should use House Hub away from home, sign into the same Tailscale network, and open that address. Other internet users cannot reach it.

Tailscale identity is kept in the external `househub-tailscale-state` Docker volume, so normal container rebuilds and updates do not require another sign-in. `TAILSCALE_HOSTNAME` in `.env` controls the private device name and defaults to `househub`.

Do not add a router port forward for House Hub when using this setup.

## Integration setup

- [Google Calendar](docs/GOOGLE_CALENDAR_SETUP.md)
- [Home Assistant household systems](docs/HOME_ASSISTANT_SETUP.md)
- [Inventory barcode scanning](docs/BARCODE_SCANNING.md)

Settings reports connection health from the live endpoints. In particular, Home Assistant is considered connected when any real weather, energy, battery/appliance or quick-control subsystem responds; it does not depend on the optional Audi integration.

## Verify

```powershell
dotnet test HouseHub.slnx --configuration Release

Set-Location src/househub.client
npm ci
npm test
npm run build
```

For the browser suite, run from `src/househub.client` with .NET 10, Node 24 and a Chromium browser:

```powershell
# Use an existing Edge installation, or install Playwright's Chromium instead.
$env:HOUSEHUB_BROWSER = 'msedge'
npm run test:household

# Optional second browser engine. Keep the previous output separate.
npx playwright install webkit
$env:HOUSEHUB_ENGINE = 'webkit'
npx playwright test --config e2e/playwright.config.ts --output ../../tests/househub-results/webkit
Remove-Item Env:HOUSEHUB_ENGINE
```

The tests launch a temporary loopback-only API and SQLite database per scenario, using synthetic inventory, cabinet data and camera frames. They exercise the production web build at phone and tablet sizes. Screenshots are written to the ignored `tests/househub-results/` directory. No Home Assistant, real camera or household credentials are required. The Playwright projects use 393 × 852 and 1024 × 768 with additional rotated and portrait captures. Windows WebKit has no live video stream in this test host: the barcode camera test requires a supported engine, and manual entry is exercised on both. Browser emulation is not a substitute for a real iPhone/iPad camera, home-screen install or live integration check.

The production container can also be checked with:

```powershell
docker compose build
```

## Product and engineering boundaries

- Home stays calm and summarises; modules manage details.
- Google Calendar remains the event source of truth.
- House Hub owns Medicine data and preserves entered doctor instructions, but never diagnoses or recommends treatment.
- Common household viewing has no login. Parent Mode prevents accidental protected changes.
- Disconnected or example data is labelled rather than presented as live.
- Core local features continue while the internet is unavailable, provided the House Hub server and home network are working. There is no browser-side offline write queue.
- There is no multi-tenancy, generic repository framework, event bus or speculative sync engine.

See [PROJECT_RULES.md](PROJECT_RULES.md) before adding another implementation slice.

## Structure

```text
HouseHub/
├── src/HouseHub.Api/          ASP.NET Core API, EF Core and SQLite
├── src/househub.client/       React/Vite PWA and visual system
├── tests/HouseHub.Api.Tests/  Backend tests
├── docs/                      Setup, persistence and integration notes
├── compose.yaml               Local production deployment
├── Dockerfile                 Multi-stage amd64/arm64 build
└── PROJECT_RULES.md           Product and engineering guardrails
```
