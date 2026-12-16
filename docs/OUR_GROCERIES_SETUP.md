# OurGroceries integration spike

House Hub contains its own C# client for the small, unofficial web protocol used by OurGroceries. It does **not** execute, package, import, or depend on `grocery-cli` or any Go code.

## Current state

- The server can sign in, discover shopping lists and categories, read active and crossed-off list history, copy item photos locally, add an item, tick or untick an item, and delete an item.
- House Hub discovers every list in the account. Three optional purpose mappings route ordinary shopping, pharmacy items, and hardware items without treating one list as the universal default.
- The integration is disabled by default.
- Settings can report whether configuration is missing and can run a Parent Mode-protected connection test.
- Inventory has an explicit review-first two-way sync with the configured Supermarket list. It adds missing active items, imports missing non-aisle shopping items, links matches, and carries crossed-off changes between linked entries.
- Inventory also has a separate, Parent Mode-protected **Import PAMA** review. It turns every aisle-prefixed Supermarket product into one Inventory record, retains the PAMA aisle and source category, copies available photos, and sets currently active shopping-list products to zero stock. It never writes back to OurGroceries.
- The sync never deletes items and never runs automatically. Inventory records, shopping state and remote linkage metadata persist in the shared House Hub database.

OurGroceries does not publish this as a supported public API. The adapter may break if its website changes. House Hub therefore keeps the integration behind `IOurGroceriesClient`, returns clear unavailable states, and never makes the rest of the local app depend on it.

## Local development configuration

Copy the `OurGroceries` section from `src/HouseHub.Api/appsettings.Local.example.json` into the ignored `src/HouseHub.Api/appsettings.Local.json` file:

```json
{
  "OurGroceries": {
    "Enabled": true,
    "Email": "your-account@example.com",
    "Password": "your-password",
    "Lists": {
      "Supermarket": "Supermarket",
      "Pharmacy": "Pharmacy",
      "Hardware": "Homemate"
    }
  }
}
```

Restart the API, open **Settings**, unlock **Parent Mode**, and press the OurGroceries row to test the connection. A successful test reports how many lists were found and verifies each configured purpose mapping. Extra lists remain discoverable even when they are not assigned one of these three purposes.

Do not put real credentials in `appsettings.json`, source control, screenshots, or chat messages. `appsettings.Local.json` is ignored by the project.

## Docker configuration

Set these values in the ignored `.env` file:

```dotenv
OUR_GROCERIES_ENABLED=true
OUR_GROCERIES_EMAIL=your-account@example.com
OUR_GROCERIES_PASSWORD=your-password
OUR_GROCERIES_LIST_SUPERMARKET=Supermarket
OUR_GROCERIES_LIST_PHARMACY=Pharmacy
OUR_GROCERIES_LIST_HARDWARE=Homemate
```

Then rebuild/restart the container.

## House Hub API surface

The following routes support the Inventory integration and future module mappings:

- `GET /api/integrations/our-groceries/status`
- `POST /api/integrations/our-groceries/test` — Parent Mode required
- `GET /api/integrations/our-groceries/lists`
- `GET /api/integrations/our-groceries/categories`
- `GET /api/integrations/our-groceries/lists/{listId}`
- `POST /api/integrations/our-groceries/photos/{photoId}/import` — Parent Mode required; validates and caches the photo locally
- `POST /api/integrations/our-groceries/lists/{listId}/items`
- `PUT /api/integrations/our-groceries/lists/{listId}/items/{itemId}/crossed-off`
- `DELETE /api/integrations/our-groceries/lists/{listId}/items/{itemId}` — Parent Mode required

Credentials stay on the server and are never returned by these routes. Upstream errors are deliberately sanitized so a response cannot leak a password or session details.

## Observed protocol

The clean C# implementation was written from observed behavior documented by the public [`lepinkainen/grocery-cli`](https://github.com/lepinkainen/grocery-cli) project:

1. Post credentials to the OurGroceries sign-in page and retain its session cookie.
2. Read the lists page and extract the household/team identifier embedded by the site.
3. Send JSON commands for list overview, list details, insertion, crossed-off state, and deletion.
4. Treat list version identifiers as opaque values that may later support efficient refreshes.

Only the protocol behavior was used. The external repository is retained under `work/` as research material and is not part of the House Hub build or runtime.

## Current Inventory flow

1. Inventory resolves the configured `Supermarket` mapping by name each time a review starts.
2. **Review Supermarket sync** fetches the live list without changing it.
3. House Hub shows separate groups for additions, imports, crossed-off updates, and existing matches.
4. **Sync now** applies only the reviewed changes and records the remote item IDs locally.
5. If a multi-write operation is interrupted, House Hub asks for a fresh review rather than blindly retrying and risking duplicates.

The catalogue import is deliberately separate from that shopping handoff:

1. **Import PAMA** reads the live Supermarket list and shows a read-only preview.
2. Only items whose names start with `[Aisle N]` are included; `[Aisle 0]` is valid for PAMA produce.
3. Historical duplicates are combined into one Inventory product.
4. A product still active in OurGroceries is imported with stock `0`; a crossed-off product starts in stock without overwriting a larger existing House Hub quantity.
5. Source categories, aisle numbers, notes, barcodes, and available photos are retained where present.
6. Confirming the import saves shared Inventory records and the House Hub photo cache on the server. It does not change or delete OurGroceries data.

Pharmacy and Hardware remain separate configured purposes; Inventory does not place ordinary household stock into either list.

## Sync boundary

Every household device now sees the same Inventory records, shopping state and OurGroceries linkage metadata through the House Hub server. Automatic background sync remains deliberately out of scope until the review-first flow has proved reliable in daily use.
