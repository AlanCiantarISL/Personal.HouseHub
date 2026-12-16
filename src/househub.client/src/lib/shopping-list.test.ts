import { describe, expect, it } from 'vitest'
import type { InventoryItem, InventoryPrototypeState, ShoppingItem } from './inventory-prototype'
import {
  addFreeTextShoppingLine,
  addScannedItemAsBought,
  applyAutoRestock,
  applyPurchase,
  isInventoryItemOnShoppingList,
  listRestockableItems,
  renameShoppingLine,
  removeShoppingLine,
  reversePurchase,
  buildStoreCatalogueView,
  buildStoreShoppingView,
  clearCrossedOff,
  findWantedLineByBarcode,
  setShoppingLineChecked,
  setShoppingLineQuantity,
} from './shopping-list'
import type { ShopTarget, StoreAisle } from './shops'

const aisles: StoreAisle[] = [
  { id: 'health', name: 'Health', order: 0 },
  { id: 'a1', number: 1, order: 1 },
  { id: 'a40', number: 40, name: 'Yogurt', order: 2 },
  { id: 'frozen', name: 'Frozen', order: 3 },
]

const pama: ShopTarget = { storeId: 'pama', name: 'PAMA', groupId: 'supermarket', aisles }
const homemate: ShopTarget = { storeId: 'homemate', name: 'Homemate', groupId: 'homemate', aisles: [] }
const pharmacy: ShopTarget = { storeId: 'pharmacy', name: 'Pharmacy', groupId: 'pharmacy', aisles: [] }

const createItem = (id: string, name: string, overrides: Partial<InventoryItem> = {}): InventoryItem => ({
  id,
  name,
  category: 'Fridge',
  quantity: 1,
  lowAt: 1,
  unit: 'item',
  emoji: '📦',
  ...overrides,
})

const createLine = (id: string, name: string, overrides: Partial<ShoppingItem> = {}): ShoppingItem => ({
  id,
  name,
  quantity: 1,
  checked: false,
  ...overrides,
})

const createState = (
  items: InventoryItem[],
  shopping: ShoppingItem[],
): InventoryPrototypeState => ({ items, shopping })

describe('store shopping view', () => {
  const state = createState(
    [
      createItem('i-yogurt', 'Greek yogurt', { placements: [{ storeId: 'pama', aisleId: 'a40' }] }),
      createItem('i-peas', 'Frozen peas', { placements: [{ storeId: 'pama', aisleId: 'frozen' }] }),
      createItem('i-vitamins', 'Vitamins', { placements: [{ storeId: 'pama', aisleId: 'health' }] }),
      createItem('i-milk', 'Milk'),
      createItem('i-ghost', 'Ghost item', { placements: [{ storeId: 'pama', aisleId: 'deleted-aisle' }] }),
      createItem('i-lidlonly', 'Off-brand cola', { onlyAtStoreIds: ['lidl'] }),
    ],
    [
      createLine('s-yogurt', 'Greek yogurt', { sourceItemId: 'i-yogurt' }),
      createLine('s-peas', 'Frozen peas', { sourceItemId: 'i-peas' }),
      createLine('s-vitamins', 'Vitamins', { sourceItemId: 'i-vitamins' }),
      createLine('s-milk', 'Milk', { sourceItemId: 'i-milk' }),
      createLine('s-ghost', 'Ghost item', { sourceItemId: 'i-ghost' }),
      createLine('s-cola', 'Off-brand cola', { sourceItemId: 'i-lidlonly' }),
      createLine('s-bread', 'Bread', { checked: true }),
    ],
  )

  it('groups wanted lines in walking order with Other last', () => {
    const view = buildStoreShoppingView(state, pama)

    expect(view.wanted.map((group) => group.header)).toEqual([
      'Health',
      'Aisle 40 — Yogurt',
      'Frozen',
      'Other',
    ])
  })

  it('skips aisles with nothing on the list', () => {
    const view = buildStoreShoppingView(state, pama)

    expect(view.wanted.map((group) => group.aisleId)).not.toContain('a1')
  })

  it('drops placements pointing at a deleted aisle into Other rather than losing them', () => {
    const view = buildStoreShoppingView(state, pama)
    const other = view.wanted.find((group) => group.header === 'Other')!

    expect(other.lines.map((line) => line.displayName).sort()).toEqual(['Ghost item', 'Milk'])
    expect(view.unplacedCount).toBe(2)
  })

  it('hides items sold only at another store and reports the count', () => {
    const view = buildStoreShoppingView(state, pama)
    const names = view.wanted.flatMap((group) => group.lines.map((line) => line.displayName))

    expect(names).not.toContain('Off-brand cola')
    expect(view.hiddenCount).toBe(1)
    expect(view.wantedCount).toBe(5)
  })

  it('separates crossed-off lines from the aisle groups', () => {
    const view = buildStoreShoppingView(state, pama)

    expect(view.crossedOff.map((line) => line.displayName)).toEqual(['Bread'])
  })

  it('shows an item in a store where it has no placement but is not restricted', () => {
    const view = buildStoreShoppingView(state, {
      storeId: 'lidl',
      name: 'LIDL',
      groupId: 'supermarket',
      aisles: [],
    })

    expect(view.wanted.map((group) => group.header)).toEqual(['Other'])
    expect(view.wanted[0]!.lines).toHaveLength(6)
  })
})

describe('free-text lines stay on the list they were written on', () => {
  it('keeps a Homemate line out of the supermarket and the pharmacy', () => {
    const state = createState([], [createLine('a', 'Squeezer', { createdAtGroupId: 'homemate' })])

    expect(buildStoreShoppingView(state, homemate).wantedCount).toBe(1)
    expect(buildStoreShoppingView(state, pama).wantedCount).toBe(0)
    expect(buildStoreShoppingView(state, pharmacy).wantedCount).toBe(0)
  })

  it('counts a line written elsewhere as hidden rather than dropping it silently', () => {
    const state = createState([], [createLine('a', 'Cough syrup', { createdAtGroupId: 'pharmacy' })])

    expect(buildStoreShoppingView(state, pama).hiddenCount).toBe(1)
  })

  it('shows lines saved before the rule existed everywhere, as they always were', () => {
    const state = createState([], [createLine('a', 'Squeezer')])

    expect(buildStoreShoppingView(state, pama).wantedCount).toBe(1)
    expect(buildStoreShoppingView(state, homemate).wantedCount).toBe(1)
  })

  it('leaves an inventory-backed line to onlyAtStoreIds, not to where it was added', () => {
    const source = createItem('i1', 'Milk', { onlyAtStoreIds: ['pama'] })
    const state = createState([source], [createLine('a', 'Milk', { sourceItemId: 'i1' })])

    expect(buildStoreShoppingView(state, pama).wantedCount).toBe(1)
  })

  it('stamps the group on a typed line and merges only within that group', () => {
    const homemateLine = addFreeTextShoppingLine([], 'Batteries', 1, 'a', 'homemate')
    expect(homemateLine[0]?.createdAtGroupId).toBe('homemate')

    const bothLists = addFreeTextShoppingLine(homemateLine, 'Batteries', 1, 'b', 'supermarket')
    expect(bothLists).toHaveLength(2)
    expect(bothLists[0]?.quantity).toBe(1)

    const merged = addFreeTextShoppingLine(homemateLine, 'batteries', 2, 'c', 'homemate')
    expect(merged).toHaveLength(1)
    expect(merged[0]?.quantity).toBe(3)
  })
})

describe('store catalogue view', () => {
  const state = createState(
    [
      createItem('i-yogurt', 'Greek yogurt', { placements: [{ storeId: 'pama', aisleId: 'a40' }] }),
      createItem('i-ricotta', 'Ricotta', { placements: [{ storeId: 'pama', aisleId: 'a40' }] }),
      createItem('i-peas', 'Frozen peas', { placements: [{ storeId: 'pama', aisleId: 'frozen' }] }),
      createItem('i-milk', 'Milk'),
      createItem('i-ghost', 'Ghost item', { placements: [{ storeId: 'pama', aisleId: 'deleted-aisle' }] }),
      createItem('i-lidlonly', 'Off-brand cola', { onlyAtStoreIds: ['lidl'] }),
    ],
    [createLine('s-yogurt', 'Greek yogurt', { sourceItemId: 'i-yogurt' })],
  )

  it('groups everything you own by this store\'s aisles, Other last', () => {
    const view = buildStoreCatalogueView(state, pama)

    expect(view.groups.map((group) => group.header)).toEqual(['Aisle 40 — Yogurt', 'Frozen', 'Other'])
    expect(view.groups[0]!.entries.map((entry) => entry.item.name)).toEqual(['Greek yogurt', 'Ricotta'])
  })

  it('excludes products sold only at another store', () => {
    const view = buildStoreCatalogueView(state, pama)
    const names = view.groups.flatMap((group) => group.entries.map((entry) => entry.item.name))

    expect(names).not.toContain('Off-brand cola')
    expect(view.total).toBe(5)
    expect(view.placedCount).toBe(3)
    expect(view.unplacedCount).toBe(2)
  })

  it('marks products already on the list so they are not added twice', () => {
    const view = buildStoreCatalogueView(state, pama)
    const entries = view.groups.flatMap((group) => group.entries)

    expect(entries.find((entry) => entry.item.id === 'i-yogurt')).toMatchObject({ onList: true, lineId: 's-yogurt' })
    expect(entries.find((entry) => entry.item.id === 'i-ricotta')?.onList).toBe(false)
  })

  it('does not mark a product whose only line is already crossed off', () => {
    const bought = createState(state.items, [createLine('s-yogurt', 'Greek yogurt', { sourceItemId: 'i-yogurt', checked: true })])
    const entries = buildStoreCatalogueView(bought, pama).groups.flatMap((group) => group.entries)

    expect(entries.find((entry) => entry.item.id === 'i-yogurt')?.onList).toBe(false)
  })

  it('filters by name, brand and category', () => {
    expect(buildStoreCatalogueView(state, pama, 'yog').groups.flatMap((g) => g.entries)).toHaveLength(1)
    expect(buildStoreCatalogueView(state, pama, 'fridge').groups.flatMap((g) => g.entries)).toHaveLength(5)
    expect(buildStoreCatalogueView(state, pama, 'nothing here').groups).toHaveLength(0)
  })
})

describe('shopping list mutations', () => {
  it('crosses off and restores a single line', () => {
    const shopping = [createLine('a', 'Milk'), createLine('b', 'Bread')]

    const crossed = setShoppingLineChecked(shopping, 'a', true)
    expect(crossed.find((line) => line.id === 'a')?.checked).toBe(true)
    expect(crossed.find((line) => line.id === 'b')?.checked).toBe(false)

    expect(setShoppingLineChecked(crossed, 'a', false).find((line) => line.id === 'a')?.checked).toBe(false)
  })

  it('never drops a quantity below one', () => {
    const shopping = [createLine('a', 'Milk', { quantity: 2 })]

    expect(setShoppingLineQuantity(shopping, 'a', 0)[0]!.quantity).toBe(1)
    expect(setShoppingLineQuantity(shopping, 'a', 4)[0]!.quantity).toBe(4)
  })

  it('renames a linked shopping line and its Inventory product together', () => {
    const state = createState(
      [createItem('i-milk', 'Milk'), createItem('i-bread', 'Bread')],
      [
        createLine('s-milk', 'Milk', { sourceItemId: 'i-milk' }),
        createLine('s-milk-old', 'Old milk label', { sourceItemId: 'i-milk', checked: true }),
        createLine('s-bread', 'Bread', { sourceItemId: 'i-bread' }),
      ],
    )

    const renamed = renameShoppingLine(state, 's-milk', '  Oat   milk  ')

    expect(renamed.items.find((item) => item.id === 'i-milk')?.name).toBe('Oat milk')
    expect(renamed.shopping.filter((line) => line.sourceItemId === 'i-milk').map((line) => line.name))
      .toEqual(['Oat milk', 'Oat milk'])
    expect(renamed.items.find((item) => item.id === 'i-bread')?.name).toBe('Bread')
  })

  it('renames a one-off shopping line without changing Inventory', () => {
    const state = createState(
      [createItem('i-milk', 'Milk')],
      [createLine('s-candles', 'Birthday candles')],
    )

    const renamed = renameShoppingLine(state, 's-candles', 'Cake candles')

    expect(renamed.shopping[0]?.name).toBe('Cake candles')
    expect(renamed.items).toEqual(state.items)
  })

  it('ignores an empty shopping-line rename', () => {
    const state = createState([], [createLine('s-candles', 'Birthday candles')])

    expect(renameShoppingLine(state, 's-candles', '   ')).toBe(state)
  })

  it('clears only the crossed-off lines', () => {
    const shopping = [createLine('a', 'Milk', { checked: true }), createLine('b', 'Bread')]

    expect(clearCrossedOff(shopping).map((line) => line.id)).toEqual(['b'])
  })

  it('merges a typed line into an existing open line instead of duplicating it', () => {
    const shopping = [createLine('a', 'Milk', { quantity: 1 })]

    const merged = addFreeTextShoppingLine(shopping, '  milk  ')
    expect(merged).toHaveLength(1)
    expect(merged[0]!.quantity).toBe(2)

    const added = addFreeTextShoppingLine(shopping, 'Bread', 1, 'b')
    expect(added.map((line) => line.name)).toEqual(['Milk', 'Bread'])
  })

  it('ignores an empty typed line', () => {
    const shopping = [createLine('a', 'Milk')]

    expect(addFreeTextShoppingLine(shopping, '   ')).toBe(shopping)
  })

  it('adds a typed line separately when the matching line is already crossed off', () => {
    const shopping = [createLine('a', 'Milk', { checked: true })]

    const next = addFreeTextShoppingLine(shopping, 'Milk', 1, 'b')
    expect(next).toHaveLength(2)
    expect(next[1]!.checked).toBe(false)
  })
})

describe('buying moves stock into inventory', () => {
  const base = () => createState(
    [createItem('i-milk', 'Milk', { quantity: 1 })],
    [
      createLine('s-milk', 'Milk', { sourceItemId: 'i-milk', quantity: 2 }),
      createLine('s-oneoff', 'Birthday candles'),
    ],
  )

  it('adds the bought quantity to stock and crosses the line off', () => {
    const next = applyPurchase(base(), 's-milk', { quantity: 2 }, '2026-08-10T10:00:00.000Z')

    expect(next.items[0]!.quantity).toBe(3)
    expect(next.shopping[0]).toMatchObject({ checked: true, bought: { quantity: 2 } })
  })

  it('records an expiry on the product when one is given', () => {
    const next = applyPurchase(base(), 's-milk', { quantity: 1, expiresOn: '2026-08-20' })

    expect(next.items[0]!.expiresOn).toBe('2026-08-20')
    expect(next.shopping[0]!.bought?.expiresOn).toBe('2026-08-20')
  })

  it('honours a corrected quantity rather than the line quantity', () => {
    const next = applyPurchase(base(), 's-milk', { quantity: 5 })

    expect(next.items[0]!.quantity).toBe(6)
    expect(next.shopping[0]!.quantity).toBe(5)
  })

  it('reverses exactly what it applied, even after the line quantity changes', () => {
    const bought = applyPurchase(base(), 's-milk', { quantity: 5 })
    // Someone edits the line afterwards; the reversal must still undo the 5 that went in.
    const edited = { ...bought, shopping: setShoppingLineQuantity(bought.shopping, 's-milk', 1) }
    const reversed = reversePurchase(edited, 's-milk')

    expect(reversed.items[0]!.quantity).toBe(1)
    expect(reversed.shopping[0]!.checked).toBe(false)
    expect(reversed.shopping[0]!.bought).toBeUndefined()
  })

  it('never drives stock below zero when reversing', () => {
    const bought = applyPurchase(base(), 's-milk', { quantity: 2 })
    const drained = { ...bought, items: [{ ...bought.items[0]!, quantity: 0 }] }

    expect(reversePurchase(drained, 's-milk').items[0]!.quantity).toBe(0)
  })

  it('crosses off a free-text line without inventing stock', () => {
    const next = applyPurchase(base(), 's-oneoff', { quantity: 3 })

    expect(next.items[0]!.quantity).toBe(1)
    expect(next.shopping[1]!.checked).toBe(true)
  })

  it('ignores a repeat purchase or a reversal of an open line', () => {
    const bought = applyPurchase(base(), 's-milk', { quantity: 2 })

    expect(applyPurchase(bought, 's-milk', { quantity: 9 })).toBe(bought)
    expect(reversePurchase(base(), 's-milk')).toEqual(base())
  })
})

describe('automatic restocking at the warn level', () => {
  const withStock = (quantity: number, lowAt = 1, overrides: Partial<InventoryItem> = {}) =>
    createItem('i-milk', 'Milk', { quantity, lowAt, ...overrides })

  it('adds an item the moment its stock crosses into the warn level', () => {
    const previous = createState([withStock(2)], [])
    const next = createState([withStock(1)], [])

    const result = applyAutoRestock(previous, next)

    expect(result.shopping).toHaveLength(1)
    expect(result.shopping[0]).toMatchObject({ name: 'Milk', sourceItemId: 'i-milk', checked: false, quantity: 1 })
  })

  it('treats Warn at 0 as automatic rebuying being switched off', () => {
    const previous = createState([withStock(1, 0)], [])
    const next = createState([withStock(0, 0)], [])

    expect(applyAutoRestock(previous, next).shopping).toHaveLength(0)
    expect(listRestockableItems(next)).toHaveLength(0)
  })

  it('leaves items that were already low alone, so an existing backlog is never swept in', () => {
    const previous = createState([withStock(1)], [])
    const next = createState([withStock(0)], [])

    expect(applyAutoRestock(previous, next).shopping).toHaveLength(0)
  })

  it('does not re-add something removed from the list by hand', () => {
    const previous = createState([withStock(2)], [])
    const crossed = applyAutoRestock(previous, createState([withStock(1)], []))
    const removed = { ...crossed, shopping: removeShoppingLine(crossed.shopping, crossed.shopping[0]!.id) }

    // Stock has not recovered, so there is no new crossing to react to.
    expect(applyAutoRestock(crossed, removed).shopping).toHaveLength(0)
  })

  it('re-arms once stock recovers and drops again', () => {
    const low = createState([withStock(1)], [])
    const restocked = createState([withStock(5)], [])
    expect(applyAutoRestock(low, restocked).shopping).toHaveLength(0)

    const lowAgain = applyAutoRestock(restocked, createState([withStock(1)], []))
    expect(lowAgain.shopping).toHaveLength(1)
  })

  it('never adds an item that is new to the document, so an import cannot flood the list', () => {
    const previous = createState([], [])
    const next = createState([withStock(0)], [])

    expect(applyAutoRestock(previous, next).shopping).toHaveLength(0)
  })

  it('does not duplicate an item already on the list', () => {
    const previous = createState([withStock(2)], [createLine('s-milk', 'Milk', { sourceItemId: 'i-milk' })])
    const next = createState([withStock(1)], [createLine('s-milk', 'Milk', { sourceItemId: 'i-milk' })])

    expect(applyAutoRestock(previous, next).shopping).toHaveLength(1)
  })

  it('adds again when the only matching line is already crossed off', () => {
    const bought = [createLine('s-milk', 'Milk', { sourceItemId: 'i-milk', checked: true })]
    const result = applyAutoRestock(createState([withStock(2)], bought), createState([withStock(1)], bought))

    expect(result.shopping.filter((line) => !line.checked)).toHaveLength(1)
  })

  it('gives every item in a batch its own line', () => {
    const previous = createState([withStock(2), createItem('i-rice', 'Rice', { quantity: 2, lowAt: 1 })], [])
    const next = createState([withStock(1), createItem('i-rice', 'Rice', { quantity: 1, lowAt: 1 })], [])

    const result = applyAutoRestock(previous, next)

    expect(result.shopping).toHaveLength(2)
    expect(new Set(result.shopping.map((line) => line.id)).size).toBe(2)
  })

  it('lists the low items not yet on the list, for the manual sweep', () => {
    const state = createState(
      [withStock(1), createItem('i-rice', 'Rice', { quantity: 9, lowAt: 1 }), createItem('i-tea', 'Tea', { quantity: 0, lowAt: 2 })],
      [createLine('s-milk', 'Milk', { sourceItemId: 'i-milk' })],
    )

    expect(listRestockableItems(state).map((item) => item.name)).toEqual(['Tea'])
  })

  it('recognizes only active shopping-list lines as already on the list', () => {
    const milk = withStock(1)

    expect(isInventoryItemOnShoppingList([
      createLine('s-milk', 'Different label', { sourceItemId: milk.id }),
    ], milk)).toBe(true)
    expect(isInventoryItemOnShoppingList([
      createLine('s-milk', '  MILK  '),
    ], milk)).toBe(true)
    expect(isInventoryItemOnShoppingList([
      createLine('s-milk', 'Milk', { sourceItemId: milk.id, checked: true }),
    ], milk)).toBe(false)
  })
})

describe('scanning against the list', () => {
  const items = [
    createItem('i-milk', 'Milk', { barcode: '5000112546415' }),
    createItem('i-bread', 'Bread', { barcode: '5010044000101' }),
  ]

  it('matches an open line by the inventory barcode', () => {
    const state = createState(items, [
      createLine('s-milk', 'Milk', { sourceItemId: 'i-milk' }),
      createLine('s-bread', 'Bread', { sourceItemId: 'i-bread', checked: true }),
    ])

    expect(findWantedLineByBarcode(state, '5000112546415')?.item.id).toBe('s-milk')
    // Already crossed off, so scanning it again is not a list hit.
    expect(findWantedLineByBarcode(state, '5010044000101')).toBeUndefined()
    expect(findWantedLineByBarcode(state, '9999999999999')).toBeUndefined()
    expect(findWantedLineByBarcode(state, 'not-a-barcode')).toBeUndefined()
  })

  it('bumps the quantity when a scanned item is already on the list', () => {
    const shopping = [createLine('s-milk', 'Milk', { sourceItemId: 'i-milk', quantity: 1 })]

    const next = addScannedItemAsBought(shopping, items[0]!)
    expect(next).toHaveLength(1)
    expect(next[0]!.quantity).toBe(2)
    expect(next[0]!.checked).toBe(true)
  })

  it('adds an unlisted scanned item straight to the crossed-off section', () => {
    const next = addScannedItemAsBought([], items[0]!, 's-new')

    expect(next).toHaveLength(1)
    expect(next[0]).toMatchObject({ id: 's-new', name: 'Milk', sourceItemId: 'i-milk', checked: true })
  })
})
