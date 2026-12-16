import type { MedicineItem } from '../api/types'
import type { InventoryPrototypeState } from './inventory-prototype'

/** Only this visible label goes on the household list. Never copy a recipient or instructions. */
export function pharmacyLabel(item: Pick<MedicineItem, 'name' | 'strengthOrForm'>) {
  return [item.name, item.strengthOrForm].map((value) => value?.trim()).filter(Boolean).join(' · ')
}

export function onPharmacyList(state: InventoryPrototypeState, label: string) {
  const clean = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
  return state.shopping.some((line) => !line.checked && !line.sourceItemId
    && line.createdAtGroupId === 'pharmacy' && clean(line.name) === clean(label))
}

export function addPharmacyReminder(state: InventoryPrototypeState, label: string, id: string): InventoryPrototypeState {
  if (!label.trim() || onPharmacyList(state, label)) return state
  return {
    ...state,
    shopping: [...state.shopping, { id, name: label.trim(), quantity: 1, checked: false, createdAtGroupId: 'pharmacy' }],
  }
}
