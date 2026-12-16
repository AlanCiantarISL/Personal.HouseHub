import type { InventoryItem, InventoryPrototypeState, ShoppingItem } from '../../lib/inventory-prototype'
import { adjustInventoryQuantity } from '../../lib/inventory-prototype'
import { applyAutoRestock } from '../../lib/shopping-list'
import { findInventoryBarcodeConflict, getBarcodeValidationMessage } from './barcode-lookup'

export interface StockChange {
  before: InventoryItem
  after: InventoryItem
  automaticLine?: ShoppingItem
}

export function changeCount(state: InventoryPrototypeState, seen: InventoryItem, delta: number) {
  const item = state.items.find((product) => product.id === seen.id)
  if (!item || item.quantity !== seen.quantity || item.quantity + delta < 0 ||
    !Number.isSafeInteger(item.quantity + delta)) return state
  return applyAutoRestock(state, { ...state, items: adjustInventoryQuantity(state.items, seen.id, delta) })
}

/** Only revert our count, never someone else’s edit or an already-purchased restock line. */
export function undoCount(state: InventoryPrototypeState, change: StockChange) {
  const { before, after, automaticLine } = change
  const latest = state.items.find((product) => product.id === before.id)
  if (!latest || latest.quantity !== after.quantity) return state
  if (automaticLine) {
    const currentLine = state.shopping.find((entry) => entry.id === automaticLine.id)
    if (JSON.stringify(currentLine) !== JSON.stringify(automaticLine)) return state
  }
  return {
    ...state,
    items: state.items.map((item) => item.id === before.id ? { ...item, quantity: before.quantity } : item),
    shopping: automaticLine ? state.shopping.filter((line) => line.id !== automaticLine.id) : state.shopping,
  }
}

export function saveProduct(state: InventoryPrototypeState, seen: InventoryItem | undefined, product: InventoryItem) {
  const latest = state.items.find((item) => item.id === product.id)
  if (JSON.stringify(latest) !== JSON.stringify(seen)) return state
  if (!product.name.trim() || !Number.isSafeInteger(product.quantity) || product.quantity < 0 ||
    !Number.isSafeInteger(product.lowAt) || product.lowAt < 0) return state
  if (product.barcode && (getBarcodeValidationMessage(product.barcode)
    || findInventoryBarcodeConflict(state.items, product.barcode, product.id))) return state
  return applyAutoRestock(state, {
    ...state,
    items: seen ? state.items.map((item) => item.id === product.id ? product : item) : [...state.items, product],
    shopping: state.shopping.map((line) => line.sourceItemId === product.id
      ? { ...line, name: product.name, pamaAisle: product.pamaAisle } : line),
  })
}

export function removeProduct(state: InventoryPrototypeState, seen: InventoryItem, linked: ShoppingItem[]) {
  const latest = state.items.find((item) => item.id === seen.id)
  if (JSON.stringify(latest) !== JSON.stringify(seen)
    || JSON.stringify(state.shopping.filter((line) => line.sourceItemId === seen.id)) !== JSON.stringify(linked)) return state
  return {
    ...state,
    items: state.items.filter((item) => item.id !== seen.id),
    shopping: state.shopping.filter((line) => line.sourceItemId !== seen.id),
  }
}
