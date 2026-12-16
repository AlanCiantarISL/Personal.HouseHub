# Try HouseHub without replacing the family’s app

The preview is a **separate installation**, not another writer to the family database. A preview item will not appear in the current app, and test edits are not promoted. Package creation does not contact Home Assistant or Tailscale.

| | Current installation | Preview |
| --- | --- | --- |
| Local add-on | `local_househub` | `local_househub_preview` |
| Container database | `/config/data/househub.db` | `/config/preview/househub.db` under a separate add-on config |
| Green host port | Keep the installed mapping (8099 on the existing Serve route) | 8109; check it is unused first |
| Access | Existing private HTTPS address | Optional separate private HTTPS device, `househub-preview` |
| External services | Existing configuration | No copied integration settings or online product lookups |
| Boot | Leave unchanged | Manual |

## 1. Build on a PC, not on the live app

Use PowerShell 7 from a clean Git checkout. Run one of these:

```powershell
# Local preview, LAN only
./home-assistant/Build-Package.ps1 -Preview

# Or add an independent Tailscale Serve template. Replace with the Green's actual private IPv4.
./home-assistant/Build-Package.ps1 -Preview -PreviewGreenAddress 192.168.10.70
```

The example is not a discovery step. Confirm the address and port before using the proxy. The command prints a new archive and Docker context under `backups/`. It stages selected application source and tracked web assets, not a local database, uploads, environment files or integration settings. Keep the package private: existing household artwork and profile assets can be part of the application.

To rehearse with Docker locally, substitute the printed directory (ending in `househub_preview`):

```powershell
docker buildx build --platform linux/arm64 --load -t househub-preview:local --build-arg BUILD_ARCH=aarch64 <context>
./home-assistant/Test-Preview.ps1
```

This tests the packaged app in a disposable container with no host ports, no external network, no mounted files, and synthetic records. It verifies startup, serving the app, a shared write, private cabinet access, local barcode lookup and persistence across a restart. Running ARM64 under emulation is **not** a physical Green or a Safari camera test.

## 2. Try it on the Green only when ready

1. Check free space for both builds and make a Home Assistant backup first. Extract just the new `househub_preview` folder into `/addons/househub_preview`. Never replace `/addons/househub` to try the preview. Reload local apps, install **HouseHub Preview**, choose a separate test PIN and leave automatic start off.
2. Start the preview. Open `http://GREEN-IP:8109` on a trusted LAN. Check the name, port and blank cabinet before entering **synthetic** data. The production integration settings are deliberately ignored. Do not copy the existing database, keys, settings or Tailscale state here. Do not use the normal upgrade script to install a preview.
3. For camera testing, use HTTPS. If the second command was used, review `househub_preview_tailscale/serve.json`: the only target must be the preview port. Install this separate local add-on, join it as a new device on the private tailnet, and use the exact HTTPS name Tailscale gives it. Do not copy an existing identity. Keep Funnel off and do not forward a router port. Restrict access to the intended family devices.
4. On the iPad, add a list task. On the phone, tick it and verify the iPad follows without reloading. Scan one item from a multi-item request: check the quantity changes by one, then Undo. Lock the cabinet on the shared display; confirm no names, pictures or instructions remain there. Retry a save with Wi-Fi interrupted, checking the recorded quantity before rescanning. Restart Preview and verify the list survives. Check the original app separately: it must be unchanged.
5. To stop the trial, stop only the two preview apps and retire the **preview** tailnet device. Keep the original app and identity untouched. Only remove preview storage once no test data is needed.

## 3. Upgrade and rollback are separate decisions

Do not copy the preview database over the live one. For the actual upgrade, use the normal package **without** `-Preview`, a version higher than the installed one, and keep the existing slug, host port, private HTTPS endpoint and configuration. This rewrite reuses the supported SQLite schema and upload paths; the medicine concurrency token is metadata on the existing update timestamp, not a destructive table conversion. Database migrations run at startup if needed.

Before changing production:

- Take a verified, restorable Home Assistant backup including the app, add-on configuration and options. Record installed versions and ports. Separately keep a private copy of the exact prior source, and the complete stopped `local_househub` configuration including `settings.json`, `data/househub.db`, any SQLite WAL/SHM sidecars, `data/uploads` and `data/keys`. Never copy only the database. Keep backups off the appliance, encrypted and out of Git.
- Stop household editing and the current app before the final copy. Do not allow two app versions to write the same SQLite file. Check there is enough room to restore before proceeding.
- The existing `Upgrade-Green.ps1` is a **live**, installation-specific updater: it stops the app, copies a backup, mirrors source and requests a rebuild via the configured Green. It expects the existing 8099 mapping; it is not the preview builder and does not roll back automatically.
- After startup, reload installed browser clients to pick up the new UI. Verify existing quantities and photos, Parent Mode, a shared reversible edit, HTTPS, camera access and enabled home controls before resuming household edits. Older open forms must reload before editing: cabinet changes now require a matching record version.
- If any check fails, stop the new app. Save the failed state separately, restore the previous source **and matching stopped configuration/options** from the same backup, and restart only that version. Verify the original address, records and controls. Changes made after the backup will need separate review; never merge two database files. Do not restore or clone the live Tailscale identity just to undo a UI upgrade.

## What “Connected” means

One Green API and SQLite database are authoritative. Foreground clients check a small, process-local change cursor every three seconds, not a copy of every list. The service publishes a hint after a committed save. Returning to the foreground or restarting the API triggers a recheck. Failed checks back off; Retry is always available. “Connected” means the API responded, not that every edit succeeded. The app does not queue offline writes.

A stale document write returns a conflict. An operation expressed as a function can be reapplied once to the latest shared document; a stale whole-document replacement is not silently retried. This is not a general field-level merge. Medicine edits instead use the timestamp from when the form opened and reject a conflicting edit for review. The sync hints and the public medicine summary contain no names, documents or instructions.
