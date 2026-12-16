import { dateToCheck, localCalendarDay } from './stock-dates'
import { readLegacyPamaAisle, stripLegacyAislePrefix } from './inventory-naming'

/** Where one inventory item lives in one store. `aisleId` references a `StoreAisle` in `shops`. */
export interface StorePlacement {
  storeId: string
  aisleId: string
}

export interface InventoryItem {
  id: string
  name: string
  category: string
  quantity: number
  lowAt: number
  unit: string
  emoji: string
  photoUrl?: string
  brand?: string
  packageSize?: string
  /** Legacy aisle field retained for existing inventory records; mirrors the PAMA placement. */
  pamaAisle?: number
  placements?: StorePlacement[]
  /** When non-empty, the item is only offered in these stores. Absent means "sold anywhere". */
  onlyAtStoreIds?: string[]
  expiresOn?: string
  note?: string
  barcode?: string
  productLookup?: {
    provider: string
    sourceUrl?: string
    attribution?: string
    importedAt: string
  }
}

export interface ShoppingItem {
  id: string
  name: string
  quantity: number
  sourceItemId?: string
  /**
   * The shop group this line was typed into. Set only for free-text lines, which belong to the
   * list they were written on: a tap washer added at Homemate has no business in the supermarket
   * list. Absent means the line predates this rule and stays visible everywhere.
   */
  createdAtGroupId?: string
  checked: boolean
  /** What actually went into stock when this was crossed off, so it can be reversed exactly. */
  bought?: {
    quantity: number
    boughtAt: string
    expiresOn?: string
    previousExpiry?: string | null
    storeId?: string
    /** How much of the original request to put back on undo (zero for off-list). */
    fromList?: number
  }
  pamaAisle?: number
}

export interface InventoryPrototypeState {
  items: InventoryItem[]
  shopping: ShoppingItem[]
  /** The household-maintained list used by every inventory category picker. */
  categories?: string[]
}

export type InventoryFilter = 'all' | 'low' | 'out' | 'dates'

export const inventoryCategories = [
  'Fridge',
  'Freezer',
  'Fruit & Veg',
  'Pantry',
  'Bakery',
  'Drinks',
  'Snacks',
  'Household',
  'Toiletries',
] as const

export function getInventoryCategories(state: Pick<InventoryPrototypeState, 'items' | 'categories'>) {
  const maintained = normalizeInventoryCategories(state.categories ?? [])
  if (maintained.length > 0) return maintained

  // Older inventory documents predate category maintenance. Preserve every category they already
  // use, while giving untouched households the original starter list.
  return normalizeInventoryCategories([
    ...inventoryCategories,
    ...state.items.map((item) => item.category),
  ])
}

export function addInventoryCategory(state: InventoryPrototypeState, name: string): InventoryPrototypeState {
  const clean = name.trim().replace(/\s+/g, ' ')
  if (!clean) return state
  const categories = getInventoryCategories(state)
  if (categories.some((category) => categoriesMatch(category, clean))) return state
  return { ...state, categories: [...categories, clean] }
}

export function renameInventoryCategory(
  state: InventoryPrototypeState,
  currentName: string,
  nextName: string,
): InventoryPrototypeState {
  const clean = nextName.trim().replace(/\s+/g, ' ')
  const categories = getInventoryCategories(state)
  if (!clean || !categories.some((category) => categoriesMatch(category, currentName))) return state
  if (categories.some((category) => !categoriesMatch(category, currentName) && categoriesMatch(category, clean))) {
    return state
  }

  return {
    ...state,
    categories: categories.map((category) => categoriesMatch(category, currentName) ? clean : category),
    items: state.items.map((item) => categoriesMatch(item.category, currentName)
      ? { ...item, category: clean }
      : item),
  }
}

export function removeInventoryCategory(
  state: InventoryPrototypeState,
  name: string,
): InventoryPrototypeState {
  const categories = getInventoryCategories(state)
  const remaining = categories.filter((category) => !categoriesMatch(category, name))
  const hasLinkedProducts = state.items.some((item) => categoriesMatch(item.category, name))
  if (hasLinkedProducts || remaining.length === 0 || remaining.length === categories.length) return state
  return { ...state, categories: remaining }
}

export function resolveInventoryCategory(
  value: string | null | undefined,
  availableCategories: string[],
) {
  const source = value?.trim()
  const categories = normalizeInventoryCategories(availableCategories)
  const exact = source
    ? categories.find((category) => categoriesMatch(category, source))
    : undefined
  if (exact) return exact

  const normalized = source?.toLocaleLowerCase() ?? ''
  const candidates: string[][] = []
  if (hasAny(normalized, ['frozen', 'ice cream'])) candidates.push(['Frozen Food', 'Freezer'])
  if (hasAny(normalized, ['dairy', 'milk', 'cheese', 'chilled', 'refrigerated'])) candidates.push(['Dairy', 'Fridge'])
  if (hasAny(normalized, ['fruit', 'vegetable', 'produce'])) candidates.push(['Fruit & Veg', 'Produce'])
  if (hasAny(normalized, ['bread', 'bakery'])) candidates.push(['Bakery'])
  if (hasAny(normalized, ['drink', 'beverage', 'water', 'juice'])) candidates.push(['Drinks'])
  if (hasAny(normalized, ['snack', 'sweet', 'confection', 'chocolate'])) candidates.push(['Snacks'])
  if (hasAny(normalized, ['household', 'cleaning', 'laundry'])) candidates.push(['Household'])
  if (hasAny(normalized, ['beauty', 'personal care', 'toiletr', 'hygiene'])) candidates.push(['Toiletries'])
  if (hasAny(normalized, ['pet', 'dog food', 'cat food', 'animal care'])) candidates.push(['Pet'])
  if (hasAny(normalized, ['ambient', 'grocery', 'pantry', 'canned', 'tinned'])) candidates.push(['Ambient', 'Pantry'])

  for (const preferences of candidates) {
    const match = preferredInventoryCategory(categories, preferences)
    if (match) return match
  }

  return preferredInventoryCategory(categories, ['Pantry', 'Ambient'])
    ?? categories[0]
    ?? 'Uncategorized'
}

const seedRows: Array<[string, string, number, number, string, string, string?]> = [
  ['Milk', 'Fridge', 1, 1, 'carton', '🥛', '/demo/inventory/milk.jpeg'],
  ['Chocolate milk', 'Fridge', 2, 1, 'cartons', '🥤', '/demo/inventory/chocolate-milk.jpg'],
  ['Eggs', 'Fridge', 4, 3, 'eggs', '🥚'],
  ['Butter', 'Fridge', 2, 1, 'packs', '🧈'],
  ['Yoghurt', 'Fridge', 6, 2, 'pots', '🥣'],
  ['Cheese', 'Fridge', 1, 1, 'pack', '🧀'],
  ['Ham', 'Fridge', 2, 1, 'packs', '🥩'],
  ['Peas', 'Freezer', 2, 1, 'bags', '🟢'],
  ['Fish fingers', 'Freezer', 1, 1, 'box', '🐟'],
  ['Ice cream', 'Freezer', 1, 1, 'tub', '🍨'],
  ['Chips', 'Freezer', 2, 1, 'bags', '🍟'],
  ['Berries', 'Freezer', 1, 1, 'bag', '🫐'],
  ['Bananas', 'Fruit & Veg', 5, 2, 'pieces', '🍌'],
  ['Apples', 'Fruit & Veg', 4, 2, 'pieces', '🍎'],
  ['Carrots', 'Fruit & Veg', 1, 1, 'bag', '🥕'],
  ['Tomatoes', 'Fruit & Veg', 3, 1, 'pieces', '🍅'],
  ['Onions', 'Fruit & Veg', 2, 1, 'pieces', '🫒'],
  ['Lettuce', 'Fruit & Veg', 1, 1, 'head', '🥬'],
  ['Pasta', 'Pantry', 3, 1, 'packs', '🍝'],
  ['Rice', 'Pantry', 1, 1, 'bag', '🍚'],
  ['Cereal', 'Pantry', 2, 1, 'boxes', '🥣'],
  ['Flour', 'Pantry', 2, 1, 'bags', '🌾'],
  ['Tinned tomatoes', 'Pantry', 5, 2, 'tins', '🥫'],
  ['Beans', 'Pantry', 4, 2, 'tins', '🫘'],
  ['Bread', 'Bakery', 2, 1, 'loaves', '🍞'],
  ['Bagels', 'Bakery', 1, 1, 'pack', '🥯'],
  ['Wraps', 'Bakery', 3, 1, 'packs', '🌯'],
  ['Orange juice', 'Drinks', 2, 1, 'cartons', '🍊'],
  ['Coffee', 'Drinks', 1, 1, 'jar', '☕'],
  ['Tea bags', 'Drinks', 1, 1, 'box', '🫖'],
  ['Squash', 'Drinks', 2, 1, 'bottles', '🧃'],
  ['Crisps', 'Snacks', 3, 1, 'bags', '🥔'],
  ['Biscuits', 'Snacks', 1, 1, 'pack', '🍪'],
  ['Chocolate', 'Snacks', 2, 1, 'bars', '🍫'],
  ['Kitchen roll', 'Household', 1, 1, 'roll', '🧻'],
  ['Bin bags', 'Household', 3, 1, 'rolls', '🗑️'],
  ['Dish soap', 'Household', 2, 1, 'bottles', '🧴'],
  ['Foil', 'Household', 1, 1, 'roll', '✨'],
  ['Toothpaste', 'Toiletries', 2, 1, 'tubes', '🪥'],
  ['Shampoo', 'Toiletries', 1, 1, 'bottle', '🧴'],
  ['Toilet roll', 'Toiletries', 4, 2, 'rolls', '🧻'],
  ['Soap', 'Toiletries', 2, 1, 'bars', '🧼'],
]

export function createInventorySeed(): InventoryPrototypeState {
  return {
    categories: [...inventoryCategories],
    items: seedRows.map(([name, category, quantity, lowAt, unit, emoji, photoUrl], index) => ({
      id: `inventory-${index + 1}`,
      name,
      category,
      quantity,
      lowAt,
      unit,
      emoji,
      ...(photoUrl ? { photoUrl } : {}),
    })),
    shopping: [
      { id: 'shopping-1', name: 'Milk', quantity: 2, sourceItemId: 'inventory-1', checked: false },
      { id: 'shopping-2', name: 'Coffee', quantity: 1, sourceItemId: 'inventory-29', checked: false },
      { id: 'shopping-3', name: 'Rice', quantity: 1, sourceItemId: 'inventory-20', checked: false },
      { id: 'shopping-4', name: 'Kitchen roll', quantity: 2, sourceItemId: 'inventory-35', checked: false },
    ],
  }
}

export function hasMeaningfulLegacyInventory(state: InventoryPrototypeState) {
  return JSON.stringify(state) !== JSON.stringify(createInventorySeed())
}

export function filterInventoryItems(
  items: InventoryItem[],
  category: string,
  query: string,
  filter: InventoryFilter,
  today = localCalendarDay(),
) {
  const tokens = query.toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return items.filter((item) => {
    const matchesCategory = category === 'All' || item.category === category
    const fields = [
      item.name,
      item.brand,
      item.packageSize,
      item.barcode,
      item.category,
      item.pamaAisle !== undefined ? `pama aisle ${item.pamaAisle}` : '',
    ].filter(Boolean).join(' ').toLocaleLowerCase()
    const matchesSearch = tokens.every((token) => fields.includes(token))
    const matchesFilter = filter === 'all'
      || (filter === 'low' && item.quantity > 0 && item.quantity <= item.lowAt)
      || (filter === 'out' && item.quantity === 0)
      || (filter === 'dates' && dateToCheck(item, today))
    return matchesCategory && matchesSearch && matchesFilter
  }).sort((left, right) => (filter === 'dates' ? left.expiresOn!.localeCompare(right.expiresOn!) : 0)
    || left.name.localeCompare(right.name, undefined, {
    sensitivity: 'base',
    numeric: true,
  }))
}

export function getInventoryStatus(item: InventoryItem): 'out' | 'low' | 'stocked' {
  if (item.quantity === 0) return 'out'
  if (item.quantity <= item.lowAt) return 'low'
  return 'stocked'
}

export function adjustInventoryQuantity(items: InventoryItem[], id: string, delta: number) {
  return items.map((item) => item.id === id
    ? { ...item, quantity: Math.max(0, item.quantity + delta) }
    : item)
}

export function upsertShoppingItem(
  shopping: ShoppingItem[],
  item: InventoryItem,
  quantity = 1,
  // Injectable so a batch added in the same millisecond cannot collide on Date.now().
  id = `shopping-${Date.now()}`,
) {
  // Don't reopen a receipt or link another product's similarly named line.
  const existing = shopping.find((line) => !line.checked && (line.sourceItemId === item.id
    || (!line.sourceItemId && !line.createdAtGroupId && line.name.toLocaleLowerCase() === item.name.toLocaleLowerCase())))
  if (existing) {
    return shopping.map((line) => line.id === existing.id
      ? {
          ...line,
          name: item.name,
          sourceItemId: item.id,
          quantity: Math.max(1, line.quantity + quantity),
          checked: false,
          pamaAisle: item.pamaAisle,
        }
      : line)
  }
  return [...shopping, {
    id,
    name: item.name,
    quantity: Math.max(1, quantity),
    sourceItemId: item.id,
    checked: false,
    ...(item.pamaAisle !== undefined ? { pamaAisle: item.pamaAisle } : {}),
  }]
}

export function normalizeInventoryAisleMetadata(state: InventoryPrototypeState): InventoryPrototypeState {
  return {
    ...state,
    items: state.items.map(normalizeAisleItem),
    shopping: state.shopping.map(normalizeAisleItem),
  }
}

function normalizeAisleItem<T extends { name: string; pamaAisle?: number }>(item: T): T {
  const name = stripLegacyAislePrefix(item.name)
  const pamaAisle = item.pamaAisle ?? readLegacyPamaAisle(item.name)
  if (name === item.name && pamaAisle === item.pamaAisle) return item
  return {
    ...item,
    name,
    ...(pamaAisle !== undefined ? { pamaAisle } : {}),
  }
}

function normalizeInventoryCategories(categories: readonly string[]) {
  return categories.reduce<string[]>((result, category) => {
    const clean = category.trim().replace(/\s+/g, ' ')
    if (clean && !result.some((existing) => categoriesMatch(existing, clean))) result.push(clean)
    return result
  }, [])
}

function categoriesMatch(left: string, right: string) {
  return left.localeCompare(right, undefined, { sensitivity: 'accent' }) === 0
}

function preferredInventoryCategory(availableCategories: string[], preferences: string[]) {
  for (const preference of preferences) {
    const match = availableCategories.find((category) => categoriesMatch(category, preference))
    if (match) return match
  }
  return undefined
}

function hasAny(value: string, candidates: string[]) {
  return candidates.some((candidate) => value.includes(candidate))
}
