import { filterInventoryItems, resolveInventoryCategory, getInventoryCategories, type InventoryItem, type InventoryPrototypeState } from './inventory-prototype'
import { isHiddenInStore, usesAisles, type ShopTarget } from './shops'

export interface ShoppingProductDraft {
  name: string
  quantity: number
  sourceItemId?: string
  category?: string
  itemId: string
  lineId: string
}

const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase()

export function exactShoppingProducts(items: InventoryItem[], name: string) {
  const clean = normalize(name)
  return items.filter((item) => normalize(item.name) === clean)
}

export function findExactShoppingProduct(items: InventoryItem[], name: string) {
  return exactShoppingProducts(items, name)[0]
}

export function searchShoppingProducts(items: InventoryItem[], query: string) {
  if (!query.trim()) return []
  return filterInventoryItems(items, 'All', query.trim().replace(/\s+/g, ' '), 'all')
    .sort((a, b) => Number(normalize(b.name) === normalize(query)) - Number(normalize(a.name) === normalize(query)))
}

/** One shared document write creates a missing product and its linked shopping line together. */
export function addShoppingProduct(state: InventoryPrototypeState, draft: ShoppingProductDraft, target?: ShopTarget): InventoryPrototypeState {
  const name = draft.name.trim().replace(/\s+/g, ' ')
  if (!name) return state
  const matches = draft.sourceItemId
    ? state.items.filter((item) => item.id === draft.sourceItemId)
    : exactShoppingProducts(state.items, name)
  if (matches.length > 1) return state
  const existing = matches[0]
  // A product removed on another device must not be silently recreated from a stale selection.
  if (draft.sourceItemId && !existing) return state
  if (existing && target && isHiddenInStore(existing, target.storeId)) return state
  const product: InventoryItem = existing ?? {
    id: draft.itemId,
    name,
    category: resolveInventoryCategory(draft.category, getInventoryCategories(state)),
    quantity: 0,
    lowAt: 0,
    unit: 'item',
    emoji: '📦',
    ...(target && !usesAisles(target) ? { onlyAtStoreIds: [target.storeId] } : {}),
  }
  const quantity = Number.isFinite(draft.quantity) ? Math.max(1, Math.trunc(draft.quantity)) : 1
  const openLine = state.shopping.find((line) => !line.checked && (
    line.sourceItemId === product.id
    || (!line.sourceItemId && normalize(line.name) === normalize(product.name)
      && !line.createdAtGroupId)
  ))
  return {
    ...state,
    items: existing ? state.items : [...state.items, product],
    shopping: openLine
      ? state.shopping.map((line) => line.id === openLine.id
        ? { ...line, name: product.name, sourceItemId: product.id, quantity: line.quantity + quantity }
        : line)
      : [...state.shopping, { id: draft.lineId, name: product.name, quantity, sourceItemId: product.id, checked: false }],
  }
}
