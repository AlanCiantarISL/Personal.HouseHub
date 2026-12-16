import { describe, expect, it } from 'vitest'
import {
  addInventoryCategory,
  adjustInventoryQuantity,
  createInventorySeed,
  filterInventoryItems,
  getInventoryCategories,
  getInventoryStatus,
  hasMeaningfulLegacyInventory,
  normalizeInventoryAisleMetadata,
  removeInventoryCategory,
  renameInventoryCategory,
  upsertShoppingItem,
} from './inventory-prototype'

describe('inventory prototype helpers', () => {
  it('filters by category, search and low stock without mutating the seed', () => {
    const seed = createInventorySeed()
    const matches = filterInventoryItems(seed.items, 'Fridge', 'milk', 'low')
    expect(matches.map((item) => item.name)).toEqual(['Milk'])
    expect(seed.items.find((item) => item.name === 'Milk')?.quantity).toBe(1)
  })

  it('sorts every filtered product view alphabetically without mutating the source order', () => {
    const seed = createInventorySeed()
    const sourceNames = seed.items.slice(0, 3).map((item) => item.name)
    const matches = filterInventoryItems(seed.items.slice(0, 3), 'Fridge', '', 'all')

    expect(matches.map((item) => item.name)).toEqual(['Chocolate milk', 'Eggs', 'Milk'])
    expect(seed.items.slice(0, 3).map((item) => item.name)).toEqual(sourceNames)
  })

  it('renames categories and updates every linked product', () => {
    const seed = createInventorySeed()
    const renamed = renameInventoryCategory(seed, 'Fridge', 'Chilled food')

    expect(getInventoryCategories(renamed)).toContain('Chilled food')
    expect(getInventoryCategories(renamed)).not.toContain('Fridge')
    expect(renamed.items.filter((item) => item.category === 'Chilled food')).toHaveLength(7)
  })

  it('removes unused categories but protects categories with linked products', () => {
    const seed = createInventorySeed()
    const added = addInventoryCategory(seed, '  Pet   supplies ')
    const removedUnused = removeInventoryCategory(added, 'pet supplies')
    const withPetProduct = {
      ...added,
      items: added.items.map((item, index) => index === 0 ? { ...item, category: 'Pet supplies' } : item),
    }
    const protectedState = removeInventoryCategory(withPetProduct, 'pet supplies')

    expect(getInventoryCategories(added)).toContain('Pet supplies')
    expect(getInventoryCategories(removedUnused)).not.toContain('Pet supplies')
    expect(getInventoryCategories(protectedState)).toContain('Pet supplies')
    expect(protectedState.items[0]?.category).toBe('Pet supplies')
  })

  it('never reduces an inventory quantity below zero', () => {
    const seed = createInventorySeed()
    const milk = seed.items.find((item) => item.name === 'Milk')!
    const changed = adjustInventoryQuantity(seed.items, milk.id, -20)
    expect(changed.find((item) => item.id === milk.id)?.quantity).toBe(0)
    expect(getInventoryStatus({ ...milk, quantity: 0 })).toBe('out')
  })

  it('combines repeated shopping additions into one line', () => {
    const seed = createInventorySeed()
    const milk = seed.items.find((item) => item.name === 'Milk')!
    const next = upsertShoppingItem(seed.shopping, milk, 1)
    expect(next.filter((item) => item.name === 'Milk')).toHaveLength(1)
    expect(next.find((item) => item.name === 'Milk')?.quantity).toBe(3)
  })

  it('carries an optional PAMA aisle into the shopping handoff', () => {
    const seed = createInventorySeed()
    const milk = { ...seed.items.find((item) => item.name === 'Milk')!, pamaAisle: 7 }
    const next = upsertShoppingItem(seed.shopping, milk, 1)

    expect(next.find((item) => item.name === 'Milk')?.pamaAisle).toBe(7)
  })

  it('migrates old aisle-prefixed lines into clean names and PAMA aisle metadata', () => {
    const seed = createInventorySeed()
    const migrated = normalizeInventoryAisleMetadata({
      ...seed,
      shopping: [{
        id: 'old-import',
        name: '[Aisle 25] Nesquick powder',
        quantity: 1,
        checked: false,
      }],
    })

    expect(migrated.shopping[0]?.name).toBe('Nesquick powder')
    expect(migrated.shopping[0]?.pamaAisle).toBe(25)
  })

  it('searches scanned product metadata as well as the display name', () => {
    const seed = createInventorySeed()
    const product = {
      ...seed.items[0]!,
      name: 'Hot & Fiery',
      brand: 'Pringles',
      packageSize: '160 g',
      barcode: '5053990183197',
    }

    expect(filterInventoryItems([product], 'All', 'Pringles', 'all')).toHaveLength(1)
    expect(filterInventoryItems([product], 'All', '160 g', 'all')).toHaveLength(1)
    expect(filterInventoryItems([product], 'All', '5053990183197', 'all')).toHaveLength(1)
  })

  it('does not migrate an untouched inventory demo but preserves changed stock', () => {
    const seed = createInventorySeed()
    expect(hasMeaningfulLegacyInventory(seed)).toBe(false)
    expect(hasMeaningfulLegacyInventory({
      ...seed,
      items: adjustInventoryQuantity(seed.items, 'inventory-1', 1),
    })).toBe(true)
  })
})
