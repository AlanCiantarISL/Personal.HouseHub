import { describe, expect, it } from 'vitest'
import type { MedicineItem } from '../api/types'
import { filterInventoryItems, upsertShoppingItem, type InventoryItem, type InventoryPrototypeState } from './inventory-prototype'
import { cabinetDateSource, filterMedicines } from './medicine'
import { addPharmacyReminder, pharmacyLabel } from './pharmacy-list'
import { recordBasketPurchase, recordScan, type ScanPurchase } from './scan-purchase'
import { addShoppingProduct } from './shopping-add'
import { applyPurchase, buildStoreShoppingView, clearCrossedOff, isInventoryItemOnShoppingList, listRestockableItems, reversePurchase } from './shopping-list'
import { createShopsSeed, findShopTarget, resolveShops } from './shops'
import { dateToCheck, localCalendarDay, stockDateLabel } from './stock-dates'

const product: InventoryItem = {
  id: 'm', name: 'Milk', brand: 'Meadow', category: 'Fridge',
  emoji: '🥛', quantity: 1, unit: 'carton', lowAt: 1, barcode: '0123456789012',
}
const line = { id: 'line', name: product.name, quantity: 3, sourceItemId: product.id, checked: false }
const base: InventoryPrototypeState = { items: [product], shopping: [line] }
const scan: ScanPurchase = {
  item: product, quantity: 1, receiptId: 'receipt', wanted: line, boughtAt: '2026-05-04T20:20:00Z',
  creating: false, storeId: 'pama',
}

describe('one scan is one confirmed purchase', () => {
  it('leaves two wanted, cannot be replayed and undoes only once', () => {
    const next = recordScan(base, scan)
    expect(next.items[0]?.quantity).toBe(2)
    expect(next.shopping[0]).toMatchObject({ quantity: 2, checked: false })
    expect(next.shopping[1]).toMatchObject({ quantity: 1, checked: true, bought: { quantity: 1 } })
    expect(recordScan(next, scan)).toBe(next)
    expect(recordScan(next, { ...scan, receiptId: 'stale-other-phone' })).toBe(next)
    const undone = reversePurchase(next, scan.receiptId)
    expect(undone).toEqual(base)
    expect(reversePurchase(undone, scan.receiptId)).toBe(undone)
  })

  it('supports repeated scans with distinct receipts and undo in either order', () => {
    const first = recordScan(base, scan)
    const both = recordScan(first, {
      ...scan, item: first.items[0]!, wanted: first.shopping[0], receiptId: 'r2', quantity: 2,
    })
    expect(both.items[0]?.quantity).toBe(4)
    expect(both.shopping.every((entry) => entry.checked)).toBe(true)
    for (const [a, b] of [['receipt', 'r2'], ['r2', 'receipt']] as const) {
      const undone = reversePurchase(reversePurchase(both, a), b)
      expect(undone.items).toEqual(base.items)
      expect(undone.shopping).toMatchObject([{ sourceItemId: 'm', quantity: 3, checked: false }])
    }
  })

  it('does not turn a mistaken off-list scan into a new shopping request', () => {
    const original = { items: [product], shopping: [] }
    const bought = recordScan(original, { ...scan, wanted: undefined })
    expect(reversePurchase(bought, scan.receiptId)).toEqual(original)
  })

  it('gives a manually checked product the same partial and store-scoped behaviour', () => {
    const unmarked = { ...product, barcode: undefined }
    const next = recordBasketPurchase({ ...base, items: [unmarked] }, { ...scan, item: unmarked })
    expect(next.shopping[0]).toMatchObject({ quantity: 2, checked: false })
    expect(next.shopping[1]?.bought?.storeId).toBe('pama')
    expect(buildStoreShoppingView(next, findShopTarget(createShopsSeed(), 'supermarket', 'lidl')!).crossedOff).toEqual([])
    expect(reversePurchase(next, scan.receiptId).shopping).toEqual(base.shopping)
  })

  it('requires a selection when two products share an exact name', () => {
    const current = { ...base, items: [product, { ...product, id: 'm2', brand: 'Second' }] }
    const draft = { name: 'milk', quantity: 1, itemId: 'new', lineId: 'new-line' }
    expect(addShoppingProduct(current, draft)).toBe(current)
    const chosen = addShoppingProduct(current, { ...draft, sourceItemId: 'm2' })
    expect(chosen.shopping[1]?.sourceItemId).toBe('m2')
  })

  it('does not count a different brand or a pharmacy request as the same stock item', () => {
    const shopping = [
      { ...line, id: 'alternative', sourceItemId: 'other' },
      { ...line, id: 'request', sourceItemId: undefined, createdAtGroupId: 'pharmacy' },
    ]
    expect(isInventoryItemOnShoppingList(shopping, product)).toBe(false)
    expect(listRestockableItems({ ...base, shopping })).toEqual([product])
  })

  it('creates a new barcode at exactly the number bought, not twice that', () => {
    const next = recordScan({ items: [], shopping: [] }, {
      ...scan, creating: true, wanted: undefined, quantity: 2, expiresOn: '2027-01-21',
    })
    expect(next.items).toMatchObject([{ quantity: 2, expiresOn: '2027-01-21' }])
    const undo = reversePurchase(next, scan.receiptId)
    expect(undo.items[0]?.quantity).toBe(0)
    expect(undo.items[0]?.expiresOn).toBeUndefined()
    expect(undo.shopping).toHaveLength(0)
  })

  it('rejects a conflicting barcode created elsewhere, including equivalent UPCs', () => {
    const current = { ...base, items: [{ ...product, id: 'another', barcode: '123456789012' }] }
    expect(recordScan(current, { ...scan, creating: true, wanted: undefined })).toBe(current)
  })

  it('will not overwrite a changed line, resurrect a deleted product or buy it at a different store', () => {
    for (const current of [
      { ...base, shopping: [{ ...line, quantity: 4 }] },
      { ...base, items: [] },
      { ...base, items: [{ ...product, onlyAtStoreIds: ['lidl'] }] },
    ]) expect(recordScan(current, scan)).toBe(current)
  })

  it('rejects invalid quantities before touching stock', () => {
    for (const quantity of [0, -1, 0.1, NaN, Infinity]) {
      expect(recordScan(base, { ...scan, quantity })).toBe(base)
      expect(applyPurchase(base, 'line', { quantity })).toBe(base)
    }
  })

  it('restores a previous date but never erases a later correction', () => {
    const old = { ...product, expiresOn: '2026-05-01' }
    const next = applyPurchase({ ...base, items: [old] }, 'line', { quantity: 3, expiresOn: '2026-06-10' })
    expect(reversePurchase(next, 'line').items[0]).toEqual(old)
    const corrected = { ...next, items: [{ ...next.items[0]!, expiresOn: '2026-06-09' }] }
    expect(reversePurchase(corrected, 'line').items[0]?.expiresOn).toBe('2026-06-09')
  })

  it('retains the purchase receipt on restocking, then clears only the visible basket', () => {
    const purchased = recordScan(base, { ...scan, quantity: 3 })
    const entries = upsertShoppingItem(purchased.shopping, product, 1, 'restock')
    expect(entries).toMatchObject([{ checked: true, quantity: 3 }, { checked: false, quantity: 1 }])
    const other = { ...line, checked: true, id: 'other' }
    const remaining = clearCrossedOff([...entries, other], new Set([scan.receiptId]))
    expect(remaining.map((entry) => entry.id)).toEqual(['restock', 'other'])
  })
})

describe('daily stock and cabinet checks', () => {
  const today = localCalendarDay(new Date(2026, 2, 28, 23, 55))

  it('includes the seventh day across a clock change, sorted by earliest date, omitting empty packs', () => {
    const items = ['2026-04-04', '2026-04-05', '2026-03-26'].map((expiresOn) => ({ ...product, expiresOn }))
    expect(filterInventoryItems(items, 'All', 'meadow milk', 'dates', today)
      .map((item) => item.expiresOn)).toEqual(['2026-03-26', '2026-04-04'])
    expect(dateToCheck({ ...items[0]!, quantity: 0 }, today)).toBe(false)
    expect(stockDateLabel('2026-03-28', today)).toBe('Expires today')
    expect(stockDateLabel('2026-03-29', today)).toBe('Expires tomorrow')
  })

  it('keeps disabled and renamed shops while projecting legacy PAMA aisles', () => {
    const shops = createShopsSeed()
    shops.groups[1]!.enabled = false
    shops.groups[0]!.destinations[0]!.name = 'Local'
    const result = resolveShops(shops, { ...base, items: [{ ...product, pamaAisle: 7 }] })
    expect(result.groups[1]?.enabled).toBe(false)
    expect(findShopTarget(result, 'supermarket', 'pama')).toMatchObject({ name: 'Local', aisles: [{ number: 7 }] })
  })

  it('finds a particular strength and distinguishes the discard date, missing date and finished packs', () => {
    const item = { name: 'Spray', strengthOrForm: '100 ml', status: 'Low', expiryState: 'Soon',
      effectiveExpiryDate: '2026-04-01', discardAfterDate: '2026-04-01' } as MedicineItem
    const noDate = { ...item, strengthOrForm: '50 ml', status: 'InStock', expiryState: 'None', effectiveExpiryDate: null } as MedicineItem
    const list = [item, noDate, { ...item, status: 'Finished' } as MedicineItem]
    expect(cabinetDateSource(item)).toBe('Discard after')
    expect(filterMedicines(list, '100 spray', '', 'Review')).toEqual([item, list[2]])
    expect(filterMedicines(list, '', '', 'NoDate')).toEqual([noDate])
  })

  it('keeps pharmacy reminders minimal, scoped and idempotent while distinguishing strengths', () => {
    const medicine = { name: 'Spray', strengthOrForm: '100 ml', reason: 'Private fixture' }
    const first = addPharmacyReminder(base, pharmacyLabel(medicine), 'first')
    expect(addPharmacyReminder(first, ' SPRAY · 100 ml ', 'second')).toBe(first)
    const second = addPharmacyReminder(first, pharmacyLabel({ ...medicine, strengthOrForm: '50 ml' }), 'third')
    expect(JSON.stringify(second)).not.toContain('Private fixture')
    expect(buildStoreShoppingView(second, findShopTarget(createShopsSeed(), 'supermarket', 'pama')!).wantedCount).toBe(1)
    const view = buildStoreShoppingView(second, findShopTarget(createShopsSeed(), 'pharmacy')!)
    expect(view.wantedCount).toBe(3)
    expect(view.wanted.map((group) => group.header)).toEqual(['Pharmacy', 'Shared list'])
    expect(view.wanted[0]!.lines).toHaveLength(2)
  })
})
