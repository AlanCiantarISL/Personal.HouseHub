# House Hub

House Hub is a self-hosted family dashboard designed primarily for a kitchen iPad. It preserves the supplied Claude visual language, dark navigation shell, global search and temporary Parent Mode while keeping household-owned records on one local server.

## What is implemented

- ASP.NET Core 10 API, EF Core, SQLite migrations, Data Protection, health checks and server-side integration credentials.
- React 19, strict TypeScript, Vite, TanStack Query, Motion, reusable cards/overlays/toasts and an iPad-first responsive layout.
- No-login household viewing. Protected changes use a temporary Parent Mode session.
- A calm Home dashboard with live Google Calendar summaries, direct quick-entry actions, Inventory Kitchen Check and a bounded Needs Attention feed.
- Live Home Assistant weather and seven-day forecast, household energy, home/phone/tablet batteries, appliance status and selected AC/vacuum quick controls.
- An Audi Q4 placeholder and climate-command seam that remain honest while the upstream Audi integration is unavailable.
- Calendar day, week and month views. Google Calendar remains the source of truth, while House Hub can create a simple event directly in a selected writable Google calendar.
- Medicine records in SQLite with structured recipients, reason, expiry handling, camera/file capture, doctor instructions and image/PDF prescription attachments.
- Shared, server-persistent Inventory, Chores, Kids/Star Quest, Recipes and meal plan, Expenses, Upkeep, Warranty, Vehicle, Notes and Pet care.
- Inventory barcode scanning with local duplicate detection, review-before-save product lookup, manual number entry and safely cached product photos.
- A mobile-first Shopping mode. It asks where you are shopping, then groups the one shared household list by that store's aisles in your walking order, with anything unplaced under Other. Scanning a barcode crosses items off, and anything new can be added from the aisle you are standing in.
- Shopping restocks Inventory as you go. Crossing an item off asks how many went in the trolley, plus an optional expiry, then moves that quantity into stock. Putting an item back takes exactly the same quantity out again.
- A Browse aisles view of everything the household owns, grouped by the current store's aisles, so a trip can be built from your own products rather than from memory.
- Automatic restocking: when a product's stock drops to its warn level, it is added to the shopping list on the spot.
- Warranty and Pet attachments stored beside the household database; Medicine and OurGroceries-imported images use the same server data area.
- Splitwise-backed shared expenses when configured, with an explicit House Hub fallback that still persists across devices.
- A review-first OurGroceries Supermarket sync and a separate PAMA catalogue import, including aisle metadata, categories and available product photos.
- Global search across Medicine and the supported shared household modules.
- PWA manifest, House Hub home-screen icon and production service worker that caches only the app shell.
- One-origin Docker build for amd64 or arm64, plus frontend and backend tests.

No module is hidden behind a “More” menu. The sidebar includes Home, Calendar, Shopping, Inventory, Medicine, Chores, Kids, Pet, Recipes, Expenses, House, Energy, Upkeep, Warranty, Vehicle, Notes and Settings.

### Shopping and store layouts

Shopping is designed for a phone in a shop; the iPad layout still works. Adding something to the list stays store-agnostic — Inventory's “Add to list” is the only action, and the same line appears in whichever shop you open.

Each store owns an ordered list of aisles, edited under **Settings → Shops and aisles** with Parent Mode. That list mixes numbered aisles with named sections that have no number, such as Frozen, Baby or Health, and the whole thing is sortable, so Health can sit first and Frozen last no matter how the numbers run. Generating a range like “aisles 1 to 45” skips numbers the store already has, so it is safe to run again.

On a phone the store screen takes over the whole display: the search bar, household status bar and tab bar are all hidden, since none of them help while shopping and the back chevron is the only navigation needed. The store name and the view switch stay frozen at the top while the list scrolls. The kitchen iPad keeps its full shell.

The store screen has two views. **To buy** is the list, grouped by aisle. **Browse aisles** is everything you own that could be bought there, also grouped by aisle, so you can walk an aisle and tap what you need onto the list. Products already on the list are marked, and anything not yet placed can be given an aisle inline.

Opening an item's options in a shop shows its photo, brand, pack size and current stock at home, which is what tells four similar packets apart on a shelf. Tapping the photo fills the screen with it; tapping again, or pressing Escape, closes it. Photos are stored on the item itself, downscaled in the browser, so anyone can take one in a shop without Parent Mode.

Crossing an item off is what puts it into stock, so a shop and an inventory top-up are the same action. The confirmation shows the resulting stock level before you commit, and un-crossing reverses exactly the quantity that was applied, even if the line was edited in between.

### Automatic restocking

An item is added to the shopping list at the moment its stock *crosses* into its warn level — using the last spare, reversing a purchase, or editing the quantity down all trigger it.

The trigger is deliberately the crossing rather than the state. Most households keep a long tail of products sitting at or below their warn level indefinitely, so reacting to the state would sweep hundreds of them onto the list at once and re-add anything removed by hand. Items already low when the feature arrived are left alone; Inventory shows how many there are and offers a one-off **Add them all**. Products new to the document are never swept in, so an import cannot flood the list.

An inventory item's aisle for a store is picked from that store's list rather than typed. Until you lay anything out, PAMA is derived from the aisle numbers already in Inventory, so the first visit is useful immediately. Placing an item in a numbered PAMA aisle keeps the older `pamaAisle` value in step, so the existing OurGroceries sync continues to work unchanged.

## Data ownership and persistence

| Area | Source of truth |
| --- | --- |
| Settings, Medicine and medicine attachments | House Hub SQLite and server uploads |
| Inventory, Chores, Kids, Recipes/meal plan, Upkeep, Warranty, Vehicle, Notes and Pet care | Shared House Hub documents in SQLite |
| Warranty and Pet documents/images | House Hub SQLite metadata and server uploads |
| Calendar events | Google Calendar; House Hub stores the encrypted connection and display mappings |
| Weather, energy, device/appliance status, quick controls and optional Audi data | Home Assistant |
| Splitwise expenses | Splitwise while connected; House Hub shared storage for explicit fallback entries |
| Shopping list, store placements and expiry | The shared House Hub `inventory` document, so a cross-off in a shop reaches the kitchen iPad immediately |
| Shops, stores and their aisle layouts | The shared House Hub `shops` document |
| OurGroceries shopping lists | OurGroceries; Inventory keeps its shared linkage and aisle metadata in House Hub |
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

The development API also reads the supported Google Calendar, OurGroceries, Splitwise and Parent Mode entries from the ignored root `.env` file, so the same private values survive ordinary local restarts and Docker runs. .NET user-secrets remain an alternative.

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

The starter verifies Docker Desktop, creates the external `househub-household-data` volume when needed, includes the private Home Assistant override when present, builds the latest code and starts the container in the background. The current PC installation has already imported the existing SQLite database, uploads and Data Protection keys into that volume.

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

`appsettings.Local.json` is mounted read-only at runtime and is never copied into the image. Keep Google Calendar, OurGroceries, Splitwise and Parent Mode deployment values in `.env`.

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
- [OurGroceries adapter and Inventory sync](docs/OUR_GROCERIES_SETUP.md)
- [Splitwise expenses](docs/SPLITWISE_SETUP.md)
- [Inventory barcode scanning](docs/BARCODE_SCANNING.md)

Settings reports connection health from the live endpoints. In particular, Home Assistant is considered connected when any real weather, energy, battery/appliance or quick-control subsystem responds; it does not depend on the optional Audi integration.

## Verify

```powershell
dotnet test HouseHub.slnx --configuration Release

Set-Location src/househub.client
npm test
npm run build
```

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
- The OurGroceries protocol is unofficial and isolated behind an interface so a website change cannot break the rest of House Hub.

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
