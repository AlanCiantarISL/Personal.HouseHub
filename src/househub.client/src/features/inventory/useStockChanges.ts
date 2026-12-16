import { useEffect, useState } from 'react'
import { useToast } from '../../components/feedback/ToastProvider'
import { upsertShoppingItem, type InventoryItem } from '../../lib/inventory-prototype'
import { isInventoryItemOnShoppingList, listRestockableItems } from '../../lib/shopping-list'
import { changeCount, undoCount, type StockChange } from './stock-edits'
import type { Pantry } from './usePantry'

export function useStockChanges(pantry: Pantry) {
  const { showToast } = useToast()
  const [last, setLast] = useState<StockChange>()

  useEffect(() => {
    if (!last) return
    const timer = window.setTimeout(() => setLast(undefined), 10_000)
    return () => window.clearTimeout(timer)
  }, [last])

  const adjust = async (item: InventoryItem, delta: number) => {
    let change: StockChange | undefined
    const saved = await pantry.save((current) => {
      const updated = changeCount(current, item, delta)
      const after = updated.items.find((product) => product.id === item.id)
      change = updated !== current && after ? {
        before: item, after,
        automaticLine: updated.shopping.find((entry) => !entry.checked && entry.sourceItemId === item.id
          && !current.shopping.some((prior) => prior.id === entry.id)),
      } : undefined
      return updated
    })
    if (!saved) return
    setLast(change)
    if (!change) showToast('Stock changed on another device. Check the latest count.', 'info')
  }

  const undo = async () => {
    if (!last) return
    let changed = false
    const saved = await pantry.save((current) => {
      const updated = undoCount(current, last)
      changed = updated !== current
      return updated
    })
    if (!saved) return
    setLast(undefined)
    if (!changed) showToast('The stock or shopping list changed. Check both before adjusting.', 'info')
  }

  const add = async (item: InventoryItem) => {
    const id = crypto.randomUUID()
    const saved = await pantry.save((current) => {
      const latest = current.items.find((entry) => entry.id === item.id)
      if (!latest || isInventoryItemOnShoppingList(current.shopping, latest)) return current
      return { ...current, shopping: upsertShoppingItem(current.shopping, latest, 1, id) }
    })
    if (saved?.shopping.some((line) => line.id === id)) showToast(item.name + ' added to shopping.', 'success')
  }

  const restock = async (selection: ReadonlySet<string>) => {
    const batch = crypto.randomUUID()
    const saved = await pantry.save((current) => {
      const needed = listRestockableItems(current).filter((item) => selection.has(item.id))
      if (!needed.length) return current
      return {
        ...current,
        shopping: needed.reduce((shopping, item, index) =>
          upsertShoppingItem(shopping, item, 1, batch + '-' + index), current.shopping),
      }
    })
    if (!saved) return false
    const count = saved.shopping.filter((line) => line.id.startsWith(batch)).length
    showToast(count ? count + ' added to shopping.' : 'The list is already up to date.', 'success')
    return true
  }

  return { last, dismiss: () => setLast(undefined), adjust, undo, add, restock }
}
