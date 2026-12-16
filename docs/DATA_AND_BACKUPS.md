# Data, PWA and backups

## What persists

For a normal local run, House Hub keeps its data under:

```text
src/HouseHub.Api/App_Data/
├── househub.db
├── househub.db-shm          present only while SQLite needs it
├── househub.db-wal          present only while SQLite needs it
├── keys/                    encrypts saved integration tokens
└── uploads/                 medicine, prescription and household files
```

The SQLite database contains settings, Medicine, shared household documents, attachment metadata, Google Calendar mappings and encrypted integration state. Inventory, Chores, Kids, Recipes, Expenses fallback entries, Upkeep, Warranty, Vehicle, Notes and Pet care are shared server documents—not per-browser data.

Back up the entire `App_Data` directory. A database file without `keys` may leave encrypted Google credentials unreadable; a database without `uploads` loses the files referenced by its records.

Google Calendar, Home Assistant, OurGroceries and connected Splitwise records remain in their specialist services and are not copied into a House Hub backup.

Private deployment configuration is separate from household data. The ignored root `.env` and `src/HouseHub.Api/appsettings.Local.json` are not included in `App_Data` or in the Docker image; recreate them on a new host or transfer them separately using a secure method.

## Safe local backup

1. Stop the House Hub API with `Ctrl+C`. The frontend may remain open, but do not make changes until the API is restarted.
2. From the House Hub folder, run:

```powershell
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupRoot = Join-Path (Get-Location) "backups\househub-$stamp"
New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
Copy-Item -LiteralPath "src\HouseHub.Api\App_Data" -Destination $backupRoot -Recurse
```

3. Confirm the new backup contains `App_Data\househub.db`, `App_Data\keys` and `App_Data\uploads`.
4. Start the API again.

Stopping the API first gives SQLite a consistent checkpoint and avoids copying a changing database/WAL pair.

## Safe local restore

Stop the API first. Keep the current `App_Data` directory as a dated safety copy rather than deleting it, then copy the backed-up `App_Data` directory into `src/HouseHub.Api`. Start the API and verify Medicine, Inventory and attachments before removing any old copy.

Do not restore only `househub.db` over a running installation.

## Docker data

The PC-hosted Docker installation stores the same directory contents in the external `househub-household-data` volume. Stop the service before exporting it:

```powershell
.\Stop-HouseHub.ps1
docker volume inspect househub-household-data
```

Use Docker Desktop’s volume export/backup facility, or mount `househub-household-data` into a temporary backup container. Back up the complete volume, not only the `.db` file. Restart with:

```powershell
.\Start-HouseHub.ps1 -NoBuild
```

The volume is external, so normal Compose stop/down commands do not delete it. Never run `docker volume rm househub-household-data` during an update.

## PWA and offline boundaries

The installed PWA is a client of the same House Hub server as every browser:

- Saves go to the API and become visible on the other devices.
- The production service worker caches only the interface shell and static assets.
- API responses, uploaded documents and photos are deliberately excluded from the cache.
- There is no browser-side write queue or second offline database.
- If the external internet is down, local household records still work while the home network and House Hub server remain available.
- If the House Hub server is down, the cached shell may open but records cannot be read or changed.

Clearing Safari site data or reinstalling the PWA does not delete server-held household records. It can remove only device-local preferences.

## Moving from PC to Raspberry Pi

1. Stop the old API and make a complete backup.
2. Install the same or newer House Hub build on the Pi.
3. Restore the complete data directory/volume before first use.
4. Recreate the private `.env` and `appsettings.Local.json`, update integration URLs and OAuth redirect configuration for the new host, and use `compose.local.yaml` when Home Assistant mappings should be mounted into Docker.
5. Start House Hub and verify data before retiring the PC copy.

Only one host should write to a given SQLite data directory.
