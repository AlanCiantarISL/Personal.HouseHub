import { useMemo } from 'react'
import { apiRequest } from '../../api/client'
import { createLocalExistingLookup, findInventoryItemByBarcode, type BarcodeLookupResponse } from './barcode-lookup'
import type { InventoryPrototypeState } from '../../lib/inventory-prototype'
import { createShopsSeed, listShopTargets, normalizeInventoryPlacements, resolveShops, type ShopsState } from '../../lib/shops'
import { useSharedHouseholdState } from '../../lib/use-shared-household-state'

const empty = (): InventoryPrototypeState => ({ items: [], shopping: [] })
export type InventoryChange = (current: InventoryPrototypeState) => InventoryPrototypeState
export type Pantry = ReturnType<typeof usePantry>

/** One shopping list and inventory. Project legacy PAMA numbers without migrating on read. */
export function usePantry() {
  const inventory = useSharedHouseholdState<InventoryPrototypeState>('inventory', empty)
  const shops = useSharedHouseholdState<ShopsState>('shops', createShopsSeed)
  const resolved = useMemo(() => resolveShops(shops.value, inventory.value), [shops.value, inventory.value])
  const placed = useMemo(() => normalizeInventoryPlacements(inventory.value, resolved), [inventory.value, resolved])
  const stores = useMemo(() => listShopTargets(resolved), [resolved])
  const lookup = async (barcode: string) => {
    const known = findInventoryItemByBarcode(inventory.value.items, barcode)
    return known ? createLocalExistingLookup(known)
      : apiRequest<BarcodeLookupResponse>('/api/inventory/barcodes/' + encodeURIComponent(barcode))
  }

  // A dropped reply does not tell us whether the server saved it. Never replay that tap.
  const unconfirmed = Boolean(inventory.saveError || shops.saveError)
  const busy = inventory.saving || shops.saving
  const save = async (change: InventoryChange) => {
    if (busy || unconfirmed) return null
    try {
      return await inventory.saveValue(change)
    } catch {
      return null
    }
  }

  return {
    inventory, shops, resolved, stores, placed, lookup, save, busy, unconfirmed,
    loading: inventory.loading || shops.loading,
    unavailable: Boolean(inventory.error || shops.error),
    refresh: async () => { await Promise.all([inventory.refresh(), shops.refresh()]) },
  }
}
