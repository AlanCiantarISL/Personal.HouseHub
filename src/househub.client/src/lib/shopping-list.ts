import { canonicalBarcode, isSupportedBarcode } from '../features/inventory/barcode-lookup'
import {
  upsertShoppingItem,
  type InventoryItem,
  type InventoryPrototypeState,
  type ShoppingItem,
} from './inventory-prototype'
import {
  formatAisleHeader,
  isHiddenInStore,
  otherAisleId,
  readPlacement,
  usesAisles,
  type ShopTarget,
} from './shops'

export interface ShoppingLine {
  item: ShoppingItem
  source?: InventoryItem
  displayName: string
}

export interface ShoppingAisleGroup {
  aisleId: string
  header: string
  lines: ShoppingLine[]
}

export interface StoreShoppingView {
  wanted: ShoppingAisleGroup[]
  crossedOff: ShoppingLine[]
  /** Wanted lines that are on the list but have no aisle set for this store. */
  unplacedCount: number
  wantedCount: number
  /** Lines hidden because the item is marked as sold only at other stores. */
  hiddenCount: number
}

/**
 * Builds the in-shop view of the single household list for one store: wanted lines grouped by
 * that store's aisles in walking order, then everything unplaced under Other, then crossed off.
 */
export function buildStoreShoppingView(
  state: InventoryPrototypeState,
  target: ShopTarget,
): StoreShoppingView {
  const sourceById = new Map(state.items.map((item) => [item.id, item]))
  const linesByAisle = new Map<string, ShoppingLine[]>()
  const dedicated: ShoppingLine[] = []
  const shared: ShoppingLine[] = []
  const crossedOff: ShoppingLine[] = []
  let hiddenCount = 0
  let wantedCount = 0

  state.shopping.forEach((item) => {
    const source = item.sourceItemId ? sourceById.get(item.sourceItemId) : undefined
    // Older receipts have no store; retain their original visibility.
    if (item.checked && item.bought?.storeId) {
      if (item.bought.storeId !== target.storeId) return
    } else if (source ? isHiddenInStore(source, target.storeId) : isFreeTextLineFromAnotherGroup(item, target.groupId)) {
      if (!item.checked) hiddenCount += 1
      return
    }

    const line: ShoppingLine = { item, displayName: item.name.trim() || 'Untitled item', ...(source ? { source } : {}) }
    if (item.checked) {
      crossedOff.push(line)
      return
    }

    wantedCount += 1
    if (!usesAisles(target)) {
      // Keep pharmacy reminders and shop-specific requests ahead of general groceries.
      if (item.createdAtGroupId === target.groupId || source?.onlyAtStoreIds?.includes(target.storeId)) {
        dedicated.push(line)
      } else {
        shared.push(line)
      }
      return
    }
    const aisleId = source ? readPlacement(source, target.storeId) : undefined
    // A placement pointing at a deleted aisle degrades to Other rather than vanishing.
    const key = aisleId && target.aisles.some((aisle) => aisle.id === aisleId) ? aisleId : otherAisleId
    linesByAisle.set(key, [...(linesByAisle.get(key) ?? []), line])
  })

  const wanted: ShoppingAisleGroup[] = target.aisles
    .filter((aisle) => linesByAisle.has(aisle.id))
    .map((aisle) => ({ aisleId: aisle.id, header: formatAisleHeader(aisle), lines: linesByAisle.get(aisle.id)! }))

  if (dedicated.length) wanted.push({ aisleId: 'dedicated', header: target.name, lines: dedicated })
  if (shared.length) wanted.push({ aisleId: 'shared', header: 'Shared list', lines: shared })
  const other = linesByAisle.get(otherAisleId)
  if (other) wanted.push({ aisleId: otherAisleId, header: 'Other', lines: other })

  return { wanted, crossedOff, unplacedCount: other?.length ?? 0, wantedCount, hiddenCount }
}

/**
 * A free-text line belongs to the list it was written on. Inventory-backed lines are unaffected:
 * where those are sold is already answered by `onlyAtStoreIds`.
 */
function isFreeTextLineFromAnotherGroup(item: ShoppingItem, groupId: string) {
  return Boolean(item.createdAtGroupId && item.createdAtGroupId !== groupId)
}

export interface CatalogueEntry {
  item: InventoryItem
  /** True when an open line for this product is already on the list. */
  onList: boolean
  lineId?: string
}

export interface CatalogueAisleGroup {
  aisleId: string
  header: string
  entries: CatalogueEntry[]
}

export interface StoreCatalogueView {
  groups: CatalogueAisleGroup[]
  total: number
  placedCount: number
  unplacedCount: number
}

/**
 * Everything the household owns that could be bought in this store, grouped by its aisles. This
 * is the browse counterpart to the wanted list: walk aisle 13, see the nine things you keep from
 * aisle 13, tap the ones you need. Products sold only at other stores are excluded.
 */
export function buildStoreCatalogueView(
  state: InventoryPrototypeState,
  target: ShopTarget,
  query = '',
): StoreCatalogueView {
  const search = query.trim().toLocaleLowerCase()
  const openLineByItemId = new Map(state.shopping
    .filter((line) => !line.checked && line.sourceItemId)
    .map((line) => [line.sourceItemId!, line.id]))
  const openLineNames = openUnlinkedNames(state.shopping)

  const entriesByAisle = new Map<string, CatalogueEntry[]>()
  let placedCount = 0
  let unplacedCount = 0
  let total = 0

  state.items.forEach((item) => {
    if (isHiddenInStore(item, target.storeId)) return
    if (search && !matchesSearch(item, search)) return

    const lineId = openLineByItemId.get(item.id)
    const entry: CatalogueEntry = {
      item,
      onList: Boolean(lineId) || openLineNames.has(normalize(item.name)),
      ...(lineId ? { lineId } : {}),
    }

    const aisleId = readPlacement(item, target.storeId)
    const placed = Boolean(aisleId && target.aisles.some((aisle) => aisle.id === aisleId))
    const key = placed ? aisleId! : otherAisleId
    entriesByAisle.set(key, [...(entriesByAisle.get(key) ?? []), entry])
    total += 1
    if (placed) placedCount += 1
    else unplacedCount += 1
  })

  const groups: CatalogueAisleGroup[] = target.aisles
    .filter((aisle) => entriesByAisle.has(aisle.id))
    .map((aisle) => ({
      aisleId: aisle.id,
      header: formatAisleHeader(aisle),
      entries: sortEntries(entriesByAisle.get(aisle.id)!),
    }))

  const other = entriesByAisle.get(otherAisleId)
  if (other) groups.push({ aisleId: otherAisleId, header: 'Other', entries: sortEntries(other) })

  return { groups, total, placedCount, unplacedCount }
}

export function isLowStock(item: InventoryItem) {
  // Warn at 0 is the explicit opt-out for automatic rebuying.
  return item.lowAt > 0 && item.quantity <= item.lowAt
}

// Legacy, unscoped free text is the only safe fallback when there is no product id.
// A different brand with the same name or an explicit pharmacy errand isn't a match.
function isUnlinkedRequest(line: ShoppingItem) {
  return !line.checked && !line.sourceItemId && !line.createdAtGroupId
}

function openUnlinkedNames(shopping: ShoppingItem[]) {
  return new Set(shopping.filter(isUnlinkedRequest).map((line) => normalize(line.name)))
}

/** True when this inventory product already has an active shopping-list line. */
export function isInventoryItemOnShoppingList(shopping: ShoppingItem[], item: InventoryItem) {
  return shopping.some((line) => !line.checked
    && (line.sourceItemId === item.id || (isUnlinkedRequest(line) && matchesName(line.name, item.name))))
}

/** Low or out, and nothing open on the list for it yet. */
export function listRestockableItems(state: InventoryPrototypeState) {
  const openIds = new Set(state.shopping.filter((line) => !line.checked).flatMap((line) => line.sourceItemId ? [line.sourceItemId] : []))
  const openNames = openUnlinkedNames(state.shopping)
  return state.items.filter((item) => isLowStock(item)
    && !openIds.has(item.id)
    && !openNames.has(normalize(item.name)))
}

/**
 * Adds items to the list at the moment their stock *crosses* into the warn level.
 *
 * Deliberately driven by the transition rather than the current state. Most households have a
 * long tail of items sitting at or below their warn level indefinitely; reacting to the state
 * would sweep all of them onto the list at once and keep re-adding anything removed by hand.
 * Items that are new to the document are never swept in, so an import cannot flood the list.
 */
export function applyAutoRestock(
  previous: InventoryPrototypeState,
  next: InventoryPrototypeState,
): InventoryPrototypeState {
  const before = new Map(previous.items.map((item) => [item.id, item]))
  const openIds = new Set(next.shopping.filter((line) => !line.checked).flatMap((line) => line.sourceItemId ? [line.sourceItemId] : []))
  const openNames = openUnlinkedNames(next.shopping)

  const additions = next.items.filter((item) => {
    const previousItem = before.get(item.id)
    if (!previousItem) return false
    if (!isLowStock(item) || isLowStock(previousItem)) return false
    return !openIds.has(item.id) && !openNames.has(normalize(item.name))
  })

  if (additions.length === 0) return next
  return {
    ...next,
    shopping: additions.reduce(
      (shopping, item, index) => upsertShoppingItem(shopping, item, 1, `shopping-auto-${Date.now()}-${index}`),
      next.shopping,
    ),
  }
}

export interface PurchaseDetails {
  quantity: number
  expiresOn?: string
  storeId?: string
  fromList?: number
}

/**
 * Records a line as bought: crosses it off and moves that quantity into stock, which is the
 * whole point of shopping inside House Hub. The applied quantity is kept on the line so
 * un-crossing can reverse exactly what was added, even if the line is edited afterwards.
 */
export function applyPurchase(
  state: InventoryPrototypeState,
  lineId: string,
  details: PurchaseDetails,
  boughtAt = new Date().toISOString(),
): InventoryPrototypeState {
  const line = state.shopping.find((candidate) => candidate.id === lineId)
  if (!line || line.checked) return state
  if (!Number.isSafeInteger(details.quantity) || details.quantity < 1) return state
  const quantity = details.quantity
  const previousExpiry = state.items.find((item) => item.id === line.sourceItemId)?.expiresOn ?? null
  const expiresOn = details.expiresOn?.trim() || undefined

  return {
    ...state,
    items: line.sourceItemId
      ? state.items.map((item) => item.id === line.sourceItemId
        ? {
            ...item,
            quantity: item.quantity + quantity,
            ...(expiresOn ? { expiresOn } : {}),
          }
        : item)
      : state.items,
    shopping: state.shopping.map((candidate) => candidate.id === lineId
      ? {
          ...candidate,
          checked: true,
          quantity,
          bought: {
            quantity, boughtAt,
            ...(details.storeId ? { storeId: details.storeId } : {}),
            ...(details.fromList !== undefined ? { fromList: details.fromList } : {}),
            ...(expiresOn ? { expiresOn, previousExpiry } : {}),
          },
        }
      : candidate),
  }
}

/** Puts a crossed-off line back on the list and takes the same quantity back out of stock. */
export function reversePurchase(
  state: InventoryPrototypeState,
  lineId: string,
): InventoryPrototypeState {
  const line = state.shopping.find((candidate) => candidate.id === lineId)
  if (!line || !line.checked) return state
  const receipt = line.bought
  const applied = receipt?.quantity ?? 0
  const restore = receipt?.fromList ?? line.quantity
  const open = line.sourceItemId && state.shopping.find((candidate) =>
    !candidate.checked && candidate.sourceItemId === line.sourceItemId)
  const shopping = state.shopping.flatMap((candidate) => {
    if (candidate.id === lineId) {
      return !restore || open ? [] : [{ ...omitBought(candidate), quantity: restore, checked: false }]
    }
    return open && candidate.id === open.id
      ? [{ ...candidate, quantity: candidate.quantity + restore }]
      : [candidate]
  })

  return {
    ...state,
    items: line.sourceItemId && applied > 0
      ? state.items.map((item) => item.id === line.sourceItemId
        ? {
            ...item,
            quantity: Math.max(0, item.quantity - applied),
            // Preserve a more recent correction and older receipts without a before value.
            ...(receipt?.previousExpiry !== undefined && item.expiresOn === receipt.expiresOn
              ? { expiresOn: receipt.previousExpiry ?? undefined } : {}),
          }
        : item)
      : state.items,
    shopping,
  }
}

export function setShoppingLineChecked(shopping: ShoppingItem[], id: string, checked: boolean) {
  return shopping.map((item) => item.id === id ? { ...item, checked } : item)
}

export function setShoppingLineQuantity(shopping: ShoppingItem[], id: string, quantity: number) {
  return shopping.map((item) => item.id === id
    ? { ...item, quantity: Math.max(1, Math.trunc(quantity)) }
    : item)
}

/** Renames a shopping line and, when linked, keeps its Inventory product and sibling lines in sync. */
export function renameShoppingLine(
  state: InventoryPrototypeState,
  lineId: string,
  name: string,
): InventoryPrototypeState {
  const clean = name.trim().replace(/\s+/g, ' ')
  const line = state.shopping.find((candidate) => candidate.id === lineId)
  if (!clean || !line) return state

  const sourceItemId = line.sourceItemId
  const shopping = state.shopping.map((candidate) =>
    candidate.id === lineId || (sourceItemId && candidate.sourceItemId === sourceItemId)
      ? { ...candidate, name: clean }
      : candidate)
  const items = sourceItemId
    ? state.items.map((item) => item.id === sourceItemId ? { ...item, name: clean } : item)
    : state.items

  return { ...state, items, shopping }
}

export function removeShoppingLine(shopping: ShoppingItem[], id: string) {
  return shopping.filter((item) => item.id !== id)
}

export function clearCrossedOff(shopping: ShoppingItem[], visibleIds?: ReadonlySet<string>) {
  return shopping.filter((item) => !item.checked || (visibleIds && !visibleIds.has(item.id)))
}

/**
 * Adds a free-text line typed in the shop. Merges into an existing open line with the same name
 * rather than creating a duplicate you would have to cross off twice.
 */
export function addFreeTextShoppingLine(
  shopping: ShoppingItem[],
  name: string,
  quantity = 1,
  id = `shopping-${Date.now()}`,
  createdAtGroupId?: string,
): ShoppingItem[] {
  const clean = name.trim()
  if (!clean) return shopping
  // Only merge with a line this list can actually see, so "batteries" at Homemate does not top up
  // a "batteries" line that belongs to the supermarket.
  const existing = shopping.find((item) => !item.checked
    && matchesName(item.name, clean)
    && !(createdAtGroupId !== undefined && isFreeTextLineFromAnotherGroup(item, createdAtGroupId)))
  if (existing) {
    return shopping.map((item) => item.id === existing.id
      ? { ...item, quantity: Math.max(1, item.quantity + quantity) }
      : item)
  }
  return [...shopping, {
    id,
    name: clean,
    quantity: Math.max(1, quantity),
    checked: false,
    ...(createdAtGroupId ? { createdAtGroupId } : {}),
  }]
}

/**
 * Records a scanned inventory item as bought. Bumps the quantity when it is already on the list,
 * otherwise adds it straight to the crossed-off section.
 */
export function addScannedItemAsBought(
  shopping: ShoppingItem[],
  source: InventoryItem,
  id = `shopping-${Date.now()}`,
): ShoppingItem[] {
  const existing = shopping.find((item) => item.sourceItemId === source.id)
    ?? shopping.find((item) => matchesName(item.name, source.name))
  if (existing) {
    return shopping.map((item) => item.id === existing.id
      ? { ...item, checked: true, quantity: Math.max(1, item.quantity + 1) }
      : item)
  }
  return [...shopping, {
    id,
    name: source.name,
    quantity: 1,
    sourceItemId: source.id,
    checked: true,
    ...(source.pamaAisle !== undefined ? { pamaAisle: source.pamaAisle } : {}),
  }]
}

/**
 * Finds an open line on the list whose inventory source carries this barcode. This runs before
 * any network lookup, so scanning something you meant to buy crosses it off immediately.
 */
export function findWantedLineByBarcode(
  state: InventoryPrototypeState,
  barcode: string,
): ShoppingLine | undefined {
  if (!isSupportedBarcode(barcode)) return undefined
  const canonical = canonicalBarcode(barcode)
  const matching = state.items.filter((item) => canonicalBarcode(item.barcode ?? '') === canonical)
  if (matching.length === 0) return undefined
  const matchingIds = new Set(matching.map((item) => item.id))

  const item = state.shopping.find((line) => !line.checked && line.sourceItemId && matchingIds.has(line.sourceItemId))
  if (!item) return undefined
  const source = state.items.find((candidate) => candidate.id === item.sourceItemId)
  return { item, displayName: item.name.trim() || 'Untitled item', ...(source ? { source } : {}) }
}

function omitBought(line: ShoppingItem): ShoppingItem {
  const next = { ...line }
  delete next.bought
  return next
}

function sortEntries(entries: CatalogueEntry[]) {
  return [...entries].sort((left, right) => left.item.name.localeCompare(right.item.name))
}

function matchesSearch(item: InventoryItem, search: string) {
  return [item.name, item.brand, item.packageSize, item.category]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase()
    .includes(search)
}

function matchesName(left: string, right: string) {
  return normalize(left) === normalize(right)
}

function normalize(value: string) {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, ' ')
}
