import type { InventoryItem, InventoryPrototypeState } from './inventory-prototype'

/**
 * An aisle or section in one store, in walking order.
 *
 * `number` is set for numbered aisles and absent for sections such as Frozen or Baby, so a
 * section can sit anywhere in the walk without pretending to have an aisle number. `order` is
 * the only sort key: numbers carry no implicit ordering.
 */
export interface StoreAisle {
  id: string
  number?: number
  name?: string
  order: number
}

export interface ShopDestination {
  id: string
  name: string
  enabled: boolean
  order: number
  aisles: StoreAisle[]
}

export interface ShopGroup {
  id: string
  name: string
  icon: string
  enabled: boolean
  order: number
  destinations: ShopDestination[]
  /** Only used when `destinations` is empty and the group is its own shopping target. */
  aisles?: StoreAisle[]
}

export interface ShopsState {
  groups: ShopGroup[]
}

/** Identifies one place you can shop, whether or not it sits under a group with siblings. */
export interface ShopTarget {
  storeId: string
  name: string
  groupId: string
  aisles: StoreAisle[]
}

export const pamaStoreId = 'pama'
export const otherAisleId = '__other__'

/**
 * Groups that are plain lists rather than a walk through a shop. Aisles and the catalogue browser
 * are a groceries idea: you do not walk Homemate by aisle number, you write down the thing you
 * need. Seeded groups only - a group added later is assumed to use aisles.
 */
const aislelessGroupIds = new Set(['pharmacy', 'homemate'])

/** True when this target lays its list out by aisle and can offer the catalogue browser. */
export function usesAisles(target: Pick<ShopTarget, 'groupId'>) {
  return !aislelessGroupIds.has(target.groupId)
}

/**
 * Store logos, keyed by store id and served from `public/stores`. Kept out of the shops document
 * on purpose: the artwork is part of the app, not household data, so renaming a store keeps its
 * logo and an already-saved document picks these up without a migration. A store with no entry
 * falls back to its lucide icon.
 */
const storeLogos: Record<string, string> = {
  pama: '/stores/pama.png',
  lidl: '/stores/lidl.jpg',
  eurospin: '/stores/eurospin.svg',
  homemate: '/stores/homemate.png',
}

export function getStoreLogo(storeId: string) {
  return storeLogos[storeId]
}

export function createShopsSeed(): ShopsState {
  return {
    groups: [
      {
        id: 'supermarket',
        name: 'Supermarket',
        icon: 'ShoppingCart',
        enabled: true,
        order: 0,
        destinations: [
          createSeedDestination(pamaStoreId, 'PAMA', 0),
          createSeedDestination('lidl', 'LIDL', 1),
          createSeedDestination('welbees', 'Welbees', 2),
          createSeedDestination('eurospin', 'Eurospin', 3),
        ],
      },
      { id: 'pharmacy', name: 'Pharmacy', icon: 'Pill', enabled: true, order: 1, destinations: [] },
      { id: 'homemate', name: 'Homemate', icon: 'Hammer', enabled: true, order: 2, destinations: [] },
    ],
  }
}

/**
 * Seeds PAMA with the aisle numbers already present in the inventory document, so the first
 * visit to the shop screen groups real items instead of dropping everything into Other.
 */
export function createShopsSeedFromInventory(state: InventoryPrototypeState): ShopsState {
  const numbers = [...new Set(state.items.flatMap((item) =>
    item.pamaAisle !== undefined ? [item.pamaAisle] : []))]
    .sort((left, right) => left - right)
  if (numbers.length === 0) return createShopsSeed()

  const seed = createShopsSeed()
  return {
    groups: seed.groups.map((group) => ({
      ...group,
      destinations: group.destinations.map((destination) => destination.id === pamaStoreId
        ? {
            ...destination,
            aisles: numbers.map((number, index) => ({
              id: createAisleId(destination.id, number),
              number,
              order: index,
            })),
          }
        : destination),
    })),
  }
}

/**
 * The shops layout to actually use. Until the household has laid out a single aisle anywhere,
 * PAMA is derived from the aisle numbers already in the inventory document, so the shop screen
 * is useful on the very first visit. The moment anything is laid out, the saved document wins.
 */
export function resolveShops(shops: ShopsState, inventory: InventoryPrototypeState): ShopsState {
  // Derive legacy PAMA placements only. Replacing the whole document would reset
  // disabled, renamed or custom stores when the last configured aisle is removed.
  if (hasAnyAisles(shops)) return shops
  const legacy = findShopTarget(createShopsSeedFromInventory(inventory), 'supermarket', pamaStoreId)
  if (!legacy?.aisles.length) return shops
  return updateShopAisles(shops, pamaStoreId, () => legacy.aisles)
}

export function hasAnyAisles(shops: ShopsState) {
  return shops.groups.some((group) => (group.aisles?.length ?? 0) > 0
    || group.destinations.some((destination) => destination.aisles.length > 0))
}

export function listShopGroups(shops: ShopsState) {
  return [...shops.groups].filter((group) => group.enabled).sort(byOrder)
}

export function listShopDestinations(group: ShopGroup) {
  return [...group.destinations].filter((destination) => destination.enabled).sort(byOrder)
}

/**
 * Resolves a route pair to the place you are actually shopping. A group with no destinations is
 * its own target, which is how Pharmacy and Homemate skip the second picker.
 */
export function findShopTarget(
  shops: ShopsState,
  groupId: string,
  destinationId?: string,
): ShopTarget | undefined {
  const group = shops.groups.find((candidate) => candidate.id === groupId)
  if (!group) return undefined

  if (group.destinations.length === 0) {
    if (destinationId && destinationId !== group.id) return undefined
    return { storeId: group.id, name: group.name, groupId: group.id, aisles: sortAisles(group.aisles ?? []) }
  }

  if (!destinationId) return undefined
  const destination = group.destinations.find((candidate) => candidate.id === destinationId)
  if (!destination) return undefined
  return {
    storeId: destination.id,
    name: destination.name,
    groupId: group.id,
    aisles: sortAisles(destination.aisles),
  }
}

export interface ShopTargetOption extends ShopTarget {
  /** "Supermarket · PAMA", or just "Pharmacy" when the group is its own target. */
  label: string
}

/** Every place that owns an aisle layout, flattened for pickers and editors. */
export function listShopTargets(shops: ShopsState): ShopTargetOption[] {
  return listShopGroups(shops).flatMap((group) => group.destinations.length === 0
    ? [{
        storeId: group.id,
        name: group.name,
        groupId: group.id,
        label: group.name,
        aisles: sortAisles(group.aisles ?? []),
      }]
    : listShopDestinations(group).map((destination) => ({
        storeId: destination.id,
        name: destination.name,
        groupId: group.id,
        label: `${group.name} · ${destination.name}`,
        aisles: sortAisles(destination.aisles),
      })))
}

export function sortAisles(aisles: StoreAisle[]) {
  return [...aisles].sort((left, right) => left.order - right.order
    || compareAisleNumbers(left, right)
    || (left.name ?? '').localeCompare(right.name ?? ''))
}

/** `Aisle 40 — Yogurt`, `Aisle 12`, or just `Frozen` for a section. */
export function formatAisleHeader(aisle: StoreAisle) {
  const name = aisle.name?.trim()
  if (aisle.number === undefined) return name || 'Unnamed section'
  return name ? `Aisle ${aisle.number} — ${name}` : `Aisle ${aisle.number}`
}

/** The shorter form used in dropdowns and chips, where the header would be too long. */
export function formatAisleOption(aisle: StoreAisle) {
  const name = aisle.name?.trim()
  if (aisle.number === undefined) return name || 'Unnamed section'
  return name ? `${aisle.number} · ${name}` : `Aisle ${aisle.number}`
}

export function findAisle(aisles: StoreAisle[], aisleId: string | undefined) {
  if (!aisleId) return undefined
  return aisles.find((aisle) => aisle.id === aisleId)
}

/**
 * Adds numbered aisles across a range, skipping numbers the store already has so a second run
 * of "generate 1 to 45" never duplicates or reorders existing aisles.
 */
export function generateNumberedAisles(
  aisles: StoreAisle[],
  storeId: string,
  from: number,
  to: number,
) {
  const start = Math.max(0, Math.min(Math.trunc(from), Math.trunc(to)))
  const end = Math.max(Math.trunc(from), Math.trunc(to))
  const existingNumbers = new Set(aisles.flatMap((aisle) => aisle.number !== undefined ? [aisle.number] : []))
  const existingIds = new Set(aisles.map((aisle) => aisle.id))
  const additions: StoreAisle[] = []

  for (let number = start; number <= end; number += 1) {
    if (existingNumbers.has(number)) continue
    additions.push({
      id: uniqueAisleId(createAisleId(storeId, number), existingIds),
      number,
      order: 0,
    })
  }

  if (additions.length === 0) return aisles
  // New numbers sort in after everything that exists, then the caller can drag them into place.
  return renumberAisles([...sortAisles(aisles), ...additions.sort((left, right) => left.number! - right.number!)])
}

export function addAisleSection(aisles: StoreAisle[], storeId: string, name: string) {
  const clean = name.trim()
  if (!clean) return aisles
  const existingIds = new Set(aisles.map((aisle) => aisle.id))
  return renumberAisles([
    ...sortAisles(aisles),
    { id: uniqueAisleId(createAisleId(storeId, clean), existingIds), name: clean, order: 0 },
  ])
}

export function updateAisle(aisles: StoreAisle[], aisleId: string, changes: Partial<StoreAisle>) {
  return aisles.map((aisle) => aisle.id === aisleId ? normalizeAisle({ ...aisle, ...changes }) : aisle)
}

export function removeAisle(aisles: StoreAisle[], aisleId: string) {
  return renumberAisles(sortAisles(aisles).filter((aisle) => aisle.id !== aisleId))
}

/**
 * Moves an aisle to a zero-based position and rewrites every `order` contiguously, so typing a
 * position or dragging can never leave two aisles tied.
 */
export function moveAisleToPosition(aisles: StoreAisle[], aisleId: string, position: number) {
  const ordered = sortAisles(aisles)
  const from = ordered.findIndex((aisle) => aisle.id === aisleId)
  if (from === -1) return aisles
  const to = Math.max(0, Math.min(ordered.length - 1, Math.trunc(position)))
  if (from === to) return renumberAisles(ordered)
  const next = [...ordered]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved!)
  return renumberAisles(next)
}

export function moveAisleBy(aisles: StoreAisle[], aisleId: string, delta: number) {
  const ordered = sortAisles(aisles)
  const from = ordered.findIndex((aisle) => aisle.id === aisleId)
  if (from === -1) return aisles
  return moveAisleToPosition(ordered, aisleId, from + delta)
}

export function renumberAisles(aisles: StoreAisle[]) {
  return aisles.map((aisle, index) => aisle.order === index ? aisle : { ...aisle, order: index })
}

/** Writes a group or destination back into the shops document, preserving everything else. */
export function updateShopDestination(
  shops: ShopsState,
  storeId: string,
  change: (destination: ShopDestination) => ShopDestination,
): ShopsState {
  return {
    groups: shops.groups.map((group) => {
      if (group.destinations.length === 0) return group
      if (!group.destinations.some((destination) => destination.id === storeId)) return group
      return {
        ...group,
        destinations: group.destinations.map((destination) => destination.id === storeId
          ? change(destination)
          : destination),
      }
    }),
  }
}

/** Aisles for a destination-less group live on the group itself, so both cases need one entry point. */
export function updateShopAisles(
  shops: ShopsState,
  storeId: string,
  change: (aisles: StoreAisle[]) => StoreAisle[],
): ShopsState {
  return {
    groups: shops.groups.map((group) => {
      if (group.destinations.length === 0) {
        return group.id === storeId ? { ...group, aisles: change(group.aisles ?? []) } : group
      }
      if (!group.destinations.some((destination) => destination.id === storeId)) return group
      return {
        ...group,
        destinations: group.destinations.map((destination) => destination.id === storeId
          ? { ...destination, aisles: change(destination.aisles) }
          : destination),
      }
    }),
  }
}

export function countItemsInAisle(items: InventoryItem[], storeId: string, aisleId: string) {
  return items.filter((item) => readPlacement(item, storeId) === aisleId).length
}

export function readPlacement(item: InventoryItem, storeId: string) {
  return item.placements?.find((placement) => placement.storeId === storeId)?.aisleId
}

/** True when the item is restricted to other stores and should not appear in this one at all. */
export function isHiddenInStore(item: InventoryItem, storeId: string) {
  const only = item.onlyAtStoreIds
  return Boolean(only && only.length > 0 && !only.includes(storeId))
}

/**
 * Sets or clears one store's placement. When the aisle carries a number and the store is PAMA,
 * `pamaAisle` is written alongside to preserve compatibility with existing inventory records.
 */
export function writePlacement(
  item: InventoryItem,
  storeId: string,
  aisleId: string | undefined,
  aisles: StoreAisle[],
): InventoryItem {
  const others = (item.placements ?? []).filter((placement) => placement.storeId !== storeId)
  const placements = aisleId ? [...others, { storeId, aisleId }] : others
  const next: InventoryItem = { ...item }
  if (placements.length > 0) next.placements = placements
  else delete next.placements

  if (storeId === pamaStoreId) {
    const number = findAisle(aisles, aisleId)?.number
    if (number !== undefined) next.pamaAisle = number
    else if (aisleId === undefined) delete next.pamaAisle
  }
  return next
}

/**
 * Projects the legacy `pamaAisle` number onto a PAMA placement, matching by aisle number. Items
 * that already carry a PAMA placement are left alone, so the shop screen is the source of truth
 * once an item has been placed there. Lives here rather than in inventory-prototype to keep the
 * inventory module free of a dependency on the shops document.
 */
export function normalizeInventoryPlacements(
  state: InventoryPrototypeState,
  shops: ShopsState,
): InventoryPrototypeState {
  const pama = findShopTarget(shops, 'supermarket', pamaStoreId)
  if (!pama) return state
  const aisleByNumber = new Map(pama.aisles.flatMap((aisle) =>
    aisle.number !== undefined ? [[aisle.number, aisle.id] as const] : []))
  if (aisleByNumber.size === 0) return state

  let changed = false
  const items = state.items.map((item) => {
    if (item.pamaAisle === undefined) return item
    if (readPlacement(item, pamaStoreId)) return item
    const aisleId = aisleByNumber.get(item.pamaAisle)
    if (!aisleId) return item
    changed = true
    return { ...item, placements: [...(item.placements ?? []), { storeId: pamaStoreId, aisleId }] }
  })

  return changed ? { ...state, items } : state
}

function createSeedDestination(id: string, name: string, order: number): ShopDestination {
  return { id, name, enabled: true, order, aisles: [] }
}

function createAisleId(storeId: string, key: number | string) {
  const slug = typeof key === 'number'
    ? `a${key}`
    : key.trim().toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section'
  return `${storeId}-${slug}`
}

function uniqueAisleId(baseId: string, existingIds: Set<string>) {
  if (!existingIds.has(baseId)) {
    existingIds.add(baseId)
    return baseId
  }
  let suffix = 2
  while (existingIds.has(`${baseId}-${suffix}`)) suffix += 1
  const id = `${baseId}-${suffix}`
  existingIds.add(id)
  return id
}

function normalizeAisle(aisle: StoreAisle): StoreAisle {
  const next: StoreAisle = { ...aisle }
  const name = next.name?.trim()
  if (name) next.name = name
  else delete next.name
  if (next.number === undefined || !Number.isInteger(next.number) || next.number < 0) delete next.number
  return next
}

function compareAisleNumbers(left: StoreAisle, right: StoreAisle) {
  if (left.number === right.number) return 0
  if (left.number === undefined) return 1
  if (right.number === undefined) return -1
  return left.number - right.number
}

function byOrder(left: { order: number }, right: { order: number }) {
  return left.order - right.order
}
