# HouseHub on Home Assistant Green

This app serves HouseHub on container port 8080. New installs default to LAN port 8080; retain the configured host port for existing installs (the existing private Serve proxy uses 8099). For a parallel trial follow home-assistant/PREVIEW.md instead. No sidebar or Home Assistant API permission is required for basic operation. Keep it on your private network.

## Prepare and install

1. On your PC use PowerShell 7 and run `./home-assistant/Build-Package.ps1` from a clean Git checkout. The installer ZIP contains selected application sources and web assets. Keep it private; do not copy credentials, uploads or household backups into it.
2. Use the Home Assistant Samba or Terminal & SSH app to extract the ZIP so that `/addons/househub/config.yaml` and `/addons/househub/Dockerfile` exist. The complete `src` directory in the package must be beside them.
3. In Home Assistant, enable Advanced Mode in your user profile. Open Settings > Apps > Install app, then use the menu to check for updates/reload. Find HouseHub under Local apps and install it. The first build on the Green may take several minutes and needs internet access.
4. Before starting, enter your existing Parent Mode PIN in the Configuration tab. Enable Start on boot and Watchdog in the Info tab.
5. Open `http://GREEN-IP:8080` or the assigned host port. Reserve the Green's IP address in your router so this address stays stable.

## Integration settings

The app maps its persistent configuration directory to `/config` inside the container. From Samba or Terminal & SSH, this is normally `/addon_configs/local_househub`. Confirm the app slug if your installation uses a different path.

Place a `settings.json` file in that directory using the same nested settings format as HouseHub's `appsettings.Local.json`. Copy the actual integration settings from the current deployment; Docker environment settings currently come from the PC's `.env`, so copying only `appsettings.Local.json` may not capture them. Do not copy credentials into the installer or Dockerfile. Restart HouseHub after changing settings. Database path, encryption key path and Parent Mode PIN are managed by the app and override this file.

## Move existing household data

1. Install the app but keep it stopped while preparing the migration.
2. Stop the current HouseHub service before taking the final copy, so there are no competing writes. Keep a separate backup of the original data.
3. Copy the complete contents of the existing `househub-household-data` Docker volume into `/addon_configs/local_househub/data`. Include `househub.db`, any SQLite WAL/SHM files, `uploads`, and `keys`. A copy of only the database will lose photos and the keys needed to decrypt saved integration tokens. Do not replace files while either HouseHub instance is running.
4. Start HouseHub on the Green and verify existing household records, photos, Parent Mode, and shopping-list writes from two devices. Then restart the app and confirm the records remain.
5. Update the household shortcuts to the new address. Leave the old service stopped once the Green is authoritative.

Home Assistant backups should include this app and its configuration folder; verify both are included and test restoring before relying on them. App restarts and updates preserve `/config`; uninstalling the app can remove its storage, so keep an independent backup.

## HTTPS and existing Tailscale access

Local HTTP is enough to open the app and edit lists. Camera barcode scanning requires HTTPS on mobile browsers. The PC's Tailscale container will not move automatically with HouseHub. Configure HTTPS access to the Green separately before retiring an existing HTTPS shortcut. Google Calendar OAuth also needs a supported HTTPS hostname and a matching authorized redirect URI; a private LAN HTTP address is not a replacement for that callback. Update `GoogleCalendar.RedirectUri` and `GoogleCalendar.FrontendBaseUrl` accordingly.

## Updates

Build a new package on the PC after changing HouseHub. Increase the version in `config.yaml`, replace the app's source directory under `/addons/househub`, reload the app store, then update/rebuild the app. Back up its data before an update because database migrations run automatically at startup. The Green can build the package itself; this initial workflow needs no registry account.
