# Inventory barcode scanning

House Hub can scan a product into Inventory with the current device's rear camera, or accept the printed barcode number manually. Scanning is review-first: a lookup can suggest product details, but it never creates or changes an Inventory record until the user confirms it.

Opening the scanner and saving Inventory changes require the temporary Parent Mode session, just like manual Inventory editing.

## iPad and PWA camera access

Safari allows live camera access only from a secure browser context. `localhost` is a special case for development, but a home-network URL such as `http://192.168.x.x:5173` is not secure enough for the iPad camera.

For the kitchen iPad:

1. Connect the iPad to the household Tailscale network.
2. Open the private HTTPS address printed by `.\Start-HouseHub.ps1`, in the form `https://househub.…ts.net`.
3. Allow Camera access when Safari asks.
4. Add that HTTPS page to the Home Screen if House Hub should run as a PWA.

An older PWA installed from the LAN HTTP address keeps that original, non-secure origin. Remove it and install the HTTPS version if live scanning is required.

If the camera is unavailable, permission is denied, or another app is using it, choose **Enter barcode instead**. Manual entry follows the same lookup and save flow. House Hub accepts numeric UPC, EAN or GTIN values containing 8, 12, 13 or 14 digits.

## What happens after a scan

1. The barcode is decoded locally in the browser. Camera frames are not uploaded.
2. House Hub checks the shared household Inventory first, including equivalent UPC/EAN forms with leading zeroes.
3. If the item already exists, House Hub does not create a duplicate or call an external product service. It opens the existing result with **Add 1 to stock**, **Edit item**, and **Scan another** actions.
4. If the barcode is new, the server queries Open Food Facts API v3.
5. If Open Food Facts has no usable product—or is temporarily unavailable—the server tries UPCitemdb's trial lookup.
6. A match opens an editable review containing the suggested name, brand, pack size, category and product image. Quantity, low-stock threshold, unit and optional PAMA aisle remain under household control.
7. Only **Add to Inventory** saves the record.

If neither source recognises the barcode, choose **Enter product details**. The ordinary Inventory editor is prefilled with the barcode; after it is saved, later scans find that household record immediately.

## What a barcode can and cannot tell House Hub

A normal retail barcode identifies a catalogue product. Depending on public data quality, it may provide:

- product name and brand;
- package size;
- a broad category suggestion;
- a product image and source attribution.

It cannot reliably provide:

- how many are currently at home;
- the household's low-stock threshold;
- the PAMA aisle used for the family's shopping order;
- the expiry date printed on this particular packet;
- whether this specific packet is opened, low or finished.

Those values are package- or household-specific and must be reviewed or entered locally. Product-source fields are suggestions, not authoritative stock or expiry data.

## Photos, attribution and persistence

For provider-supplied images, House Hub attempts to keep a validated local copy rather than leaving the Inventory record dependent on that provider's image URL. The server downloads a suggested image only when it passes its safety checks:

- HTTPS from a small allowlist of known product-image hosts;
- no redirects to another host;
- JPEG, PNG or WebP content only;
- file signature must match the declared image type;
- maximum size of 5 MB;
- a generated local filename contained within the barcode upload directory.

Validated images are cached under the same server data area as other House Hub uploads and served from `/uploads/barcodes/`. They therefore follow the normal Docker volume and backup rules. A missing, unsafe or failed image does not prevent the product details from being reviewed and saved. The review also allows an adult to replace or remove the suggested image URL; manually supplied URLs are not described as provider-validated cache entries.

The saved Inventory record retains the numeric barcode, lookup provider, source page when supplied, attribution and import time. Open Food Facts results preserve the contributor/database and image attribution; UPCitemdb results identify its product catalogue. Attribution remains visible in the review rather than being discarded when an image is copied locally.

Confirmed items are stored in the shared `inventory` household document in SQLite. They appear on every browser and PWA using that House Hub server; clearing Safari storage does not remove them.

## Privacy and external services

Camera decoding happens on the device. For a barcode already known to House Hub, the lookup remains local.

For a new barcode, the House Hub server sends the numeric barcode—not a camera frame—to Open Food Facts and, when needed, UPCitemdb. If a provider supplies a product image, the server retrieves that image from an approved external image host. Those services can receive the household server's public network address and normal request metadata under their own privacy policies.

No household login, Parent Mode PIN, Inventory contents or integration credentials are sent to the product providers. Product lookup requires internet access; the rest of the shared Inventory remains local and usable when those providers are offline.

## Rate limits and unavailable providers

Public product catalogues are best-effort services. House Hub handles timeouts, malformed responses, HTTP failures and rate limits as warnings:

- it continues from Open Food Facts to UPCitemdb when possible;
- it shows an honest no-match/unavailable result rather than inventing product data;
- manual product entry always remains available;
- a safe product match can still be used when only its image fails;
- successful lookups are cached in memory for 12 hours, ordinary misses for 30 minutes, and temporary provider failures for 2 minutes to avoid aggressive retries.

There is no background scan or automatic product creation.

## Future Shopping-page reuse

The provider clients, validation, duplicate check and normalized lookup response live behind the single read-only endpoint:

```text
GET /api/inventory/barcodes/{barcode}
```

The Inventory scanner uses that endpoint today. A future House Hub Shopping page can reuse the same lookup seam to recognise a product and propose a shopping action without duplicating the Open Food Facts, UPCitemdb or image-safety code. Shopping-specific behavior—such as adding an existing Inventory item to a list—should remain a separate, explicit user action.
