import type { InventoryItem, InventoryPrototypeState, ShoppingItem } from '../../lib/inventory-prototype'
import { removeShoppingLine, renameShoppingLine, setShoppingLineChecked, setShoppingLineQuantity } from '../../lib/shopping-list'
import { findShopTarget, readPlacement, resolveShops, updateShopAisles, writePlacement, type ShopsState, type ShopTarget, type StoreAisle } from '../../lib/shops'

type Edit = { name: string; quantity: number } | 'remove' | 'done'

/** An old options sheet must never rename, reduce or remove a receipt bought on another phone. */
export function editLine(state: InventoryPrototypeState, seen: ShoppingItem, edit: Edit) {
  const latest = state.shopping.find((line) => line.id === seen.id)
  if (!latest || latest.checked || latest.name !== seen.name || latest.quantity !== seen.quantity
    || latest.sourceItemId !== seen.sourceItemId) return state
  if (edit === 'remove') return { ...state, shopping: removeShoppingLine(state.shopping, latest.id) }
  if (edit === 'done') return latest.sourceItemId && state.items.some((item) => item.id === latest.sourceItemId)
    ? state : { ...state, shopping: setShoppingLineChecked(state.shopping, latest.id, true) }
  if (!Number.isSafeInteger(edit.quantity) || edit.quantity < 1 || !edit.name.trim()) return state
  const renamed = edit.name === seen.name ? state : renameShoppingLine(state, latest.id, edit.name)
  return edit.quantity === seen.quantity ? renamed
    : { ...renamed, shopping: setShoppingLineQuantity(renamed.shopping, latest.id, edit.quantity) }
}

export function assignAisle(state: InventoryPrototypeState, seen: InventoryItem, target: ShopTarget, aisleId?: string) {
  const { storeId, aisles } = target
  if (aisleId && !aisles.some((aisle) => aisle.id === aisleId)) return state
  const latest = state.items.find((item) => item.id === seen.id)
  if (!latest || readPlacement(latest, storeId) !== readPlacement(seen, storeId)
    || (storeId === 'pama' && latest.pamaAisle !== seen.pamaAisle)) return state
  const placed = writePlacement(latest, storeId, aisleId, aisles)
  return { ...state, items: state.items.map((item) => item.id === latest.id ? placed : item) }
}

export function saveWalkingOrder(
  shops: ShopsState, inventory: InventoryPrototypeState, original: ShopTarget, next: StoreAisle[],
) {
  const resolved = resolveShops(shops, inventory)
  const target = findShopTarget(resolved, original.groupId, original.storeId)
  if (!target || JSON.stringify(target.aisles) !== JSON.stringify(original.aisles)) return shops
  return updateShopAisles(resolved, target.storeId, () => next)
}
