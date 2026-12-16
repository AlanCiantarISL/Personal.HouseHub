import { describe, expect, it } from 'vitest'
import type { InventoryItem, InventoryPrototypeState, ShoppingItem } from '../../lib/inventory-prototype'
import { changeCount, removeProduct, saveProduct, undoCount } from './stock-edits'

const oil: InventoryItem = {
  id: 'oil', name: 'Olive oil', quantity: 2, unit: 'bottles', lowAt: 1, category: 'Pantry', emoji: '',
  onlyAtStoreIds: ['pama'], pamaAisle: 7, barcode: '0123456789012', note: 'For cooking',
}
const errand: ShoppingItem = { id: 'a', name: 'Parcel', checked: false, quantity: 1 }
const initial: InventoryPrototypeState = { items: [oil], shopping: [errand], categories: ['Pantry'] }

describe('Inventory adjustments on a shared shelf', () => {
  it('only undoes its own stock change and automatically created restock line', () => {
    const next = changeCount(initial, oil, -1)
    expect(next.items[0]?.quantity).toBe(1)
    const automaticLine = next.shopping.find((item) => item.sourceItemId === oil.id)!
    expect(automaticLine).toMatchObject({ name: oil.name, quantity: 1, checked: false })
    const after = next.items[0]!
    const renamed = { ...after, name: 'Sunflower oil' }
    const other = { ...errand, quantity: 2 }
    const latest = { ...next, items: [renamed], shopping: [automaticLine, other] }
    expect(undoCount(latest, { before: oil, after, automaticLine })).toEqual({
      ...initial, items: [{ ...renamed, quantity: 2 }], shopping: [other],
    })
  })

  it('will not undo through a family member’s later stock change, purchase, or list edit', () => {
    const next = changeCount(initial, oil, -1)
    const automaticLine = next.shopping.find((item) => item.sourceItemId === oil.id)!
    const change = { before: oil, after: next.items[0]!, automaticLine }
    for (const live of [
      { ...next, items: [{ ...oil, quantity: 3 }] },
      { ...next, shopping: [{ ...automaticLine, quantity: 3 }] },
      { ...next, shopping: [{ ...automaticLine, checked: true }] },
      { ...next, shopping: [errand] },
    ]) expect(undoCount(live, change)).toBe(live)
  })

  it('rejects stale quantities, underflow, fractions and a deleted product', () => {
    expect(changeCount(initial, { ...oil, quantity: 3 }, 1)).toBe(initial)
    expect(changeCount(initial, oil, -3)).toBe(initial)
    expect(changeCount(initial, oil, 0.1)).toBe(initial)
    expect(changeCount(initial, { ...oil, id: 'gone' }, 1)).toBe(initial)
  })

  it('retains the legacy aisle and restrictions while updating the linked list, never a lookalike', () => {
    const link = { ...errand, id: 'b', name: oil.name, sourceItemId: oil.id }
    const state = { ...initial, shopping: [errand, link] }
    const updated = { ...oil, name: 'Cooking oil' }
    expect(saveProduct(state, oil, updated)).toEqual({
      ...state, items: [updated], shopping: [errand, { ...link, name: updated.name, pamaAisle: 7 }],
    })
    expect(saveProduct(state, undefined, { ...oil, id: 'other' })).toBe(state)
    expect(saveProduct(state, { ...oil, quantity: 10 }, updated)).toBe(state)
    expect(removeProduct(state, oil, [])).toBe(state)
    expect(removeProduct(state, oil, [link])).toEqual({ ...state, items: [], shopping: [errand] })
  })
})
