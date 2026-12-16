import { describe, expect, it } from 'vitest'
import type { InventoryItem, InventoryPrototypeState, ShoppingItem } from '../../lib/inventory-prototype'
import { createShopsSeed, findShopTarget, readPlacement, resolveShops } from '../../lib/shops'
import { assignAisle, editLine, saveWalkingOrder } from './trip-edits'

const oil: InventoryItem = {
  id: 'oil', name: 'Olive oil', quantity: 2, unit: 'bottles', lowAt: 1, category: 'Pantry', emoji: '',
  pamaAisle: 7, placements: [{ storeId: 'lidl', aisleId: 'sauces' }],
}
const line: ShoppingItem = { id: 'a', name: oil.name, sourceItemId: oil.id, checked: false, quantity: 3 }
const initial: InventoryPrototypeState = { items: [oil], shopping: [line] }
const shops = createShopsSeed()
const route = findShopTarget(resolveShops(shops, initial), 'supermarket', 'pama')!
const section = { id: 'market', name: 'Market', order: 0 }

describe('Planning a shared shopping trip', () => {
  it('refuses to modify a receipt, stale request or invalid count', () => {
    const checked = { ...initial, shopping: [{ ...line, checked: true }] }
    expect(editLine(checked, line, 'remove')).toBe(checked)
    expect(editLine(initial, { ...line, quantity: 2 }, 'remove')).toBe(initial)
    expect(editLine(initial, line, { name: oil.name, quantity: 0 })).toBe(initial)
    expect(editLine(initial, line, { name: oil.name, quantity: 1.5 })).toBe(initial)
    expect(editLine(initial, line, { name: oil.name, quantity: 2 }).shopping[0]?.quantity).toBe(2)
  })

  it('does not silently mark stock as bought via the errand shortcut', () => {
    expect(editLine(initial, line, 'done')).toBe(initial)
    const errand = { id: 'b', name: 'Pick up parcel', checked: false, quantity: 1 }
    expect(editLine({ ...initial, shopping: [errand] }, errand, 'done').shopping[0]?.checked).toBe(true)
  })

  it('keeps the other shop’s placement and a newer stock count when moving a product', () => {
    const target = { ...route, aisles: [section] }
    const restocked = { ...initial, items: [{ ...oil, quantity: 8 }] }
    const placed = assignAisle(restocked, oil, target, section.id)
    expect(placed.items[0]?.quantity).toBe(8)
    expect(readPlacement(placed.items[0]!, 'lidl')).toBe('sauces')
    expect(readPlacement(placed.items[0]!, 'pama')).toBe(section.id)
    expect(assignAisle(placed, oil, target, undefined)).toBe(placed)
    expect(assignAisle(initial, oil, target, 'removed')).toBe(initial)
  })

  it('can extend a legacy route, never overwrite a walk changed by another device', () => {
    const next = [section, ...route.aisles.map((aisle, index) => ({ ...aisle, order: index + 1 }))]
    const changed = saveWalkingOrder(shops, initial, route, next)
    expect(findShopTarget(changed, 'supermarket', 'pama')?.aisles).toEqual(next)
    expect(saveWalkingOrder(changed, initial, route, [])).toBe(changed)
    expect(findShopTarget(changed, 'supermarket', 'lidl')).toEqual(findShopTarget(shops, 'supermarket', 'lidl'))
  })
})
