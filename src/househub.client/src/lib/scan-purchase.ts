import { findInventoryBarcodeConflict, isSupportedBarcode } from '../features/inventory/barcode-lookup'
import type { InventoryItem, InventoryPrototypeState, ShoppingItem } from './inventory-prototype'
import { applyPurchase } from './shopping-list'
import { isHiddenInStore } from './shops'

export interface BasketPurchase {
  receiptId: string
  boughtAt: string
  item: InventoryItem
  wanted?: ShoppingItem
  quantity: number
  expiresOn?: string
  storeId: string
}

export interface ScanPurchase extends BasketPurchase {
  creating: boolean
}

export function recordScan(state: InventoryPrototypeState, scan: ScanPurchase): InventoryPrototypeState {
  const { barcode, id } = scan.item
  if (!barcode || !isSupportedBarcode(barcode)) return state
  if (findInventoryBarcodeConflict(state.items, barcode, scan.creating ? undefined : id)) return state
  if (!scan.creating) {
    if (state.items.find((item) => item.id === id)?.barcode !== barcode) return state
    return recordBasketPurchase(state, scan)
  }
  if (state.items.some((item) => item.id === id)) return state
  const item = { ...scan.item, quantity: 0, expiresOn: undefined }
  const prepared = { ...state, items: [...state.items, item] }
  const updated = recordBasketPurchase(prepared, { ...scan, item })
  return updated === prepared ? state : updated
}

/**
 * Apply one confirmed purchase to the shared document, including on a revision retry.
 * Each receipt has its own id, so scanning one of three cartons leaves two wanted,
 * and undo can put back just that carton. Don't repurpose the original list line.
 */
export function recordBasketPurchase(state: InventoryPrototypeState, purchase: BasketPurchase): InventoryPrototypeState {
  const { receiptId, boughtAt, quantity, expiresOn, storeId } = purchase
  if (!Number.isSafeInteger(quantity) || quantity <= 0) return state
  if (state.shopping.some((line) => line.id === receiptId)) return state
  const item = state.items.find((current) => current.id === purchase.item.id)
  if (!item || item.quantity !== purchase.item.quantity || isHiddenInStore(item, storeId)) return state

  const wanted = state.shopping.find((line) => !line.checked && line.sourceItemId === item.id)
  if (wanted?.id !== purchase.wanted?.id || wanted?.quantity !== purchase.wanted?.quantity) return state
  const fromList = Math.min(quantity, wanted?.quantity ?? 0)
  const shopping = state.shopping.flatMap((line) => {
    if (line.id !== wanted?.id) return [line]
    return line.quantity > fromList ? [{ ...line, quantity: line.quantity - fromList }] : []
  })
  shopping.push({ id: receiptId, name: item.name, sourceItemId: item.id, quantity, checked: false })
  return applyPurchase({ ...state, shopping }, receiptId, { quantity, expiresOn, fromList, storeId }, boughtAt)
}
