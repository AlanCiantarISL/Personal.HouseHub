import { describe, expect, it } from 'vitest'
import { addShoppingProduct, findExactShoppingProduct, searchShoppingProducts, type ShoppingProductDraft } from './shopping-add'
import { applyPurchase, buildStoreShoppingView } from './shopping-list'
import type { InventoryItem, InventoryPrototypeState } from './inventory-prototype'
import type { ShopTarget } from './shops'

const milk: InventoryItem = { id: 'milk', name: 'Whole milk', category: 'Fridge', quantity: 2, lowAt: 1, unit: 'carton', emoji: '' }
const draft = (overrides: Partial<ShoppingProductDraft> = {}): ShoppingProductDraft => ({ name: 'Whole milk', quantity: 1, itemId: 'new-product', lineId: 'new-line', ...overrides })
const state = (): InventoryPrototypeState => ({ items: [milk], shopping: [], categories: ['Fridge', 'Pantry'] })
const pharmacy: ShopTarget = { storeId: 'pharmacy', groupId: 'pharmacy', name: 'Pharmacy', aisles: [] }

describe('inventory-first shopping additions', () => {
  it('finds partial names and brands and reuses an exact name regardless of spacing or case', () => {
    expect(searchShoppingProducts([{ ...milk, brand: 'Benna' }], 'benn')).toHaveLength(1)
    expect(searchShoppingProducts([milk], 'milk')).toEqual([milk])
    expect(findExactShoppingProduct([milk], '  WHOLE   milk ')).toBe(milk)
    const next = addShoppingProduct(state(), draft({ name: '  WHOLE   milk ' }))
    expect(next.items).toEqual([milk])
    expect(next.shopping[0]!).toMatchObject({ name: milk.name, sourceItemId: milk.id })
  })

  it('creates a new product and linked line together without claiming it is in stock', () => {
    const before = state()
    const next = addShoppingProduct(before, draft({ name: 'Coffee', quantity: 3, category: 'Pantry' }))
    expect(before.items).toEqual([milk])
    expect(next.items[1]!).toMatchObject({ id: 'new-product', name: 'Coffee', quantity: 0, category: 'Pantry' })
    expect(next.shopping[0]!).toMatchObject({ sourceItemId: 'new-product', quantity: 3, checked: false })
    const bought = applyPurchase(next, 'new-line', { quantity: 3 })
    expect(bought.items[1]!.quantity).toBe(3)
  })

  it('reuses the selected inventory product, merges its open line, and preserves stock', () => {
    const next = addShoppingProduct(state(), draft({ name: 'milk', sourceItemId: milk.id }))
    const again = addShoppingProduct(next, draft({ sourceItemId: milk.id, quantity: 2 }))
    expect(again.items).toEqual([milk])
    expect(again.shopping).toHaveLength(1)
    expect(again.shopping[0]!.quantity).toBe(3)
  })

  it('links an older free-text entry and keeps purchases separate from a new need', () => {
    const before = { ...state(), shopping: [{ id: 'old', name: 'Whole milk', quantity: 1, checked: false }] }
    const next = addShoppingProduct(before, draft())
    expect(next.shopping).toHaveLength(1)
    expect(next.shopping[0]!).toMatchObject({ sourceItemId: milk.id, quantity: 2 })
    const bought = applyPurchase(next, 'old', { quantity: 2 })
    const again = addShoppingProduct(bought, draft())
    expect(again.shopping).toHaveLength(2)
    expect(again.shopping[0]!.checked).toBe(true)
    expect(again.shopping[1]!).toMatchObject({ checked: false, quantity: 1 })
    expect(again.items[0]!.quantity).toBe(4)
  })

  it('handles a product created on another phone before this draft is rebased', () => {
    const concurrent = { ...state(), items: [{ ...milk, id: 'other-phone', name: 'Coffee' }] }
    const next = addShoppingProduct(concurrent, draft({ name: 'Coffee' }))
    expect(next.items).toHaveLength(1)
    expect(next.shopping[0]!.sourceItemId).toBe('other-phone')
    expect(addShoppingProduct(state(), draft({ sourceItemId: 'removed' }))).toEqual(state())
  })

  it('keeps new pharmacy products out of supermarket lists and respects existing store restrictions', () => {
    const next = addShoppingProduct(state(), draft({ name: 'Plasters' }), pharmacy)
    expect(next.items[1]!.onlyAtStoreIds).toEqual(['pharmacy'])
    expect(buildStoreShoppingView(next, pharmacy).wantedCount).toBe(1)
    expect(buildStoreShoppingView(next, { storeId: 'pama', groupId: 'supermarket', name: 'PAMA', aisles: [] }).wantedCount).toBe(0)
    const restricted = { ...state(), items: [{ ...milk, onlyAtStoreIds: ['pama'] }] }
    expect(addShoppingProduct(restricted, draft(), pharmacy)).toBe(restricted)
  })
})
