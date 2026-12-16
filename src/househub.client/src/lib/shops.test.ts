import { describe, expect, it } from 'vitest'
import type { InventoryItem, InventoryPrototypeState } from './inventory-prototype'
import {
  addAisleSection,
  createShopsSeed,
  createShopsSeedFromInventory,
  findShopTarget,
  formatAisleHeader,
  generateNumberedAisles,
  isHiddenInStore,
  moveAisleBy,
  moveAisleToPosition,
  normalizeInventoryPlacements,
  pamaStoreId,
  readPlacement,
  removeAisle,
  sortAisles,
  updateShopAisles,
  writePlacement,
  type StoreAisle,
} from './shops'

const createItem = (overrides: Partial<InventoryItem> = {}): InventoryItem => ({
  id: 'inventory-1',
  name: 'Milk',
  category: 'Fridge',
  quantity: 1,
  lowAt: 1,
  unit: 'carton',
  emoji: '🥛',
  ...overrides,
})

const createState = (items: InventoryItem[]): InventoryPrototypeState => ({ items, shopping: [] })

describe('store aisles', () => {
  it('orders sections and numbered aisles purely by walking order', () => {
    let aisles = generateNumberedAisles([], pamaStoreId, 1, 3)
    aisles = addAisleSection(aisles, pamaStoreId, 'Health')
    aisles = addAisleSection(aisles, pamaStoreId, 'Frozen')

    // Health walks first, Frozen walks last, regardless of the numbers around them.
    aisles = moveAisleToPosition(aisles, aisles.find((aisle) => aisle.name === 'Health')!.id, 0)

    expect(sortAisles(aisles).map(formatAisleHeader)).toEqual([
      'Health',
      'Aisle 1',
      'Aisle 2',
      'Aisle 3',
      'Frozen',
    ])
  })

  it('generates a range without duplicating or reordering aisles that already exist', () => {
    const first = generateNumberedAisles([], pamaStoreId, 1, 3)
    const second = generateNumberedAisles(first, pamaStoreId, 1, 5)

    expect(second.map((aisle) => aisle.number)).toEqual([1, 2, 3, 4, 5])
    expect(second.filter((aisle) => aisle.number === 2)).toHaveLength(1)
    expect(second.find((aisle) => aisle.number === 1)?.id)
      .toBe(first.find((aisle) => aisle.number === 1)?.id)
  })

  it('keeps order values contiguous and tie-free after any move', () => {
    const aisles = generateNumberedAisles([], pamaStoreId, 1, 5)
    const moved = moveAisleToPosition(aisles, aisles.find((aisle) => aisle.number === 5)!.id, 1)

    expect(moved.map((aisle) => aisle.order)).toEqual([0, 1, 2, 3, 4])
    expect(sortAisles(moved).map((aisle) => aisle.number)).toEqual([1, 5, 2, 3, 4])
  })

  it('clamps a move past either end instead of losing the aisle', () => {
    const aisles = generateNumberedAisles([], pamaStoreId, 1, 3)
    const first = aisles.find((aisle) => aisle.number === 1)!

    expect(sortAisles(moveAisleBy(aisles, first.id, -5)).map((aisle) => aisle.number)).toEqual([1, 2, 3])
    expect(sortAisles(moveAisleBy(aisles, first.id, 9)).map((aisle) => aisle.number)).toEqual([2, 3, 1])
  })

  it('formats numbered aisles, labelled aisles and sections distinctly', () => {
    const numbered: StoreAisle = { id: 'a', number: 12, order: 0 }
    const labelled: StoreAisle = { id: 'b', number: 40, name: 'Yogurt', order: 1 }
    const section: StoreAisle = { id: 'c', name: 'Frozen', order: 2 }

    expect(formatAisleHeader(numbered)).toBe('Aisle 12')
    expect(formatAisleHeader(labelled)).toBe('Aisle 40 — Yogurt')
    expect(formatAisleHeader(section)).toBe('Frozen')
  })
})

describe('shop targets', () => {
  it('treats a group with no destinations as its own shopping target', () => {
    const shops = createShopsSeed()

    expect(findShopTarget(shops, 'pharmacy')?.storeId).toBe('pharmacy')
    expect(findShopTarget(shops, 'supermarket')).toBeUndefined()
    expect(findShopTarget(shops, 'supermarket', pamaStoreId)?.name).toBe('PAMA')
  })

  it('stores aisles on the group itself when the group has no destinations', () => {
    const shops = updateShopAisles(createShopsSeed(), 'homemate', (aisles) =>
      addAisleSection(aisles, 'homemate', 'Timber'))

    expect(findShopTarget(shops, 'homemate')?.aisles.map(formatAisleHeader)).toEqual(['Timber'])
  })
})

describe('placements', () => {
  it('seeds PAMA from the aisle numbers already in the inventory document', () => {
    const shops = createShopsSeedFromInventory(createState([
      createItem({ id: 'a', pamaAisle: 40 }),
      createItem({ id: 'b', pamaAisle: 5 }),
      createItem({ id: 'c', pamaAisle: 40 }),
      createItem({ id: 'd' }),
    ]))

    expect(findShopTarget(shops, 'supermarket', pamaStoreId)?.aisles.map((aisle) => aisle.number))
      .toEqual([5, 40])
  })

  it('projects the legacy pamaAisle onto a placement without touching existing ones', () => {
    const shops = createShopsSeedFromInventory(createState([createItem({ pamaAisle: 40 })]))
    const aisleId = findShopTarget(shops, 'supermarket', pamaStoreId)!.aisles[0]!.id
    const state = createState([
      createItem({ id: 'a', pamaAisle: 40 }),
      createItem({ id: 'b', pamaAisle: 40, placements: [{ storeId: pamaStoreId, aisleId: 'kept' }] }),
    ])

    const migrated = normalizeInventoryPlacements(state, shops)

    expect(readPlacement(migrated.items[0]!, pamaStoreId)).toBe(aisleId)
    expect(readPlacement(migrated.items[1]!, pamaStoreId)).toBe('kept')
  })

  it('writes pamaAisle back for existing inventory records', () => {
    const aisles: StoreAisle[] = [
      { id: 'pama-a40', number: 40, order: 0 },
      { id: 'pama-frozen', name: 'Frozen', order: 1 },
    ]

    const placed = writePlacement(createItem(), pamaStoreId, 'pama-a40', aisles)
    expect(placed.pamaAisle).toBe(40)

    // A section has no number to express, so the legacy field is left exactly as it was.
    const sectioned = writePlacement(placed, pamaStoreId, 'pama-frozen', aisles)
    expect(sectioned.pamaAisle).toBe(40)
    expect(readPlacement(sectioned, pamaStoreId)).toBe('pama-frozen')

    const cleared = writePlacement(sectioned, pamaStoreId, undefined, aisles)
    expect(cleared.pamaAisle).toBeUndefined()
    expect(cleared.placements).toBeUndefined()
  })

  it('keeps placements for other stores when one store changes', () => {
    const aisles: StoreAisle[] = [{ id: 'lidl-a3', number: 3, order: 0 }]
    const item = createItem({ placements: [{ storeId: pamaStoreId, aisleId: 'pama-a40' }] })

    const next = writePlacement(item, 'lidl', 'lidl-a3', aisles)

    expect(readPlacement(next, pamaStoreId)).toBe('pama-a40')
    expect(readPlacement(next, 'lidl')).toBe('lidl-a3')
  })

  it('hides an item only from stores outside its onlyAtStoreIds list', () => {
    const exclusive = createItem({ onlyAtStoreIds: [pamaStoreId] })

    expect(isHiddenInStore(exclusive, pamaStoreId)).toBe(false)
    expect(isHiddenInStore(exclusive, 'lidl')).toBe(true)
    expect(isHiddenInStore(createItem(), 'lidl')).toBe(false)
    expect(isHiddenInStore(createItem({ onlyAtStoreIds: [] }), 'lidl')).toBe(false)
  })

  it('leaves items referencing a deleted aisle intact for the view to reassign', () => {
    const aisles = generateNumberedAisles([], pamaStoreId, 1, 2)
    const removed = removeAisle(aisles, aisles[0]!.id)

    expect(removed.map((aisle) => aisle.number)).toEqual([2])
    expect(removed.map((aisle) => aisle.order)).toEqual([0])
  })
})
