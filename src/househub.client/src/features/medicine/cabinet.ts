import type { MedicineItem, MedicineStatus, MedicineUpsertRequest } from '../../api/types'
import { cabinetDateSource, filterMedicines, type MedicineFilter } from '../../lib/medicine'
import { canonicalBarcode } from '../inventory/barcode-lookup'

export const stockStates: MedicineStatus[] = ['InStock', 'Low', 'Finished']
export function recipientChoices(recipients: string[]) {
  // The legacy recipient field can include a longer free-text note. Preserve it in
  // the editor but never turn it into a suggested person.
  const names = recipients.filter(name =>
    !/^(?:everyone|kids)$/i.test(name) && /^\p{L}[\p{L}\p{M}’'-]{0,30}$/u.test(name))
  return ['Everyone', ...new Set(names)]
}
export const filters = {
  All: 'All medicines', Review: 'Needs review', Low: 'Running low', Finished: 'Finished',
  Expired: 'Past date', ExpiringSoon: 'Next 30 days', NoDate: 'Missing date', InStock: 'In stock', History: 'History',
}
export const sorts = { priority: 'Review first', soonest: 'Soonest date', latest: 'Latest date', name: 'Name A–Z', recent: 'Recently changed' }

export type Shelf = MedicineFilter | 'History'
export type Order = keyof typeof sorts
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export function displayDate(value: string) {
  // DateOnly from the cabinet is a calendar date, not a UTC timestamp.
  return dateFormat.format(new Date(value + 'T12:00:00'))
}

export function dateLine(item: MedicineItem) {
  if (item.status === 'Finished') return null
  const days = item.daysUntilExpiry
  const date = item.effectiveExpiryDate
  if (!date) return { text: 'No expiry or discard date', timing: '', tone: 'missing' }
  const timing = item.expiryState === 'Expired' ? (item.discardAfterDate === date ? 'Past discard date' : 'Expired')
    : days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow'
    : item.expiryState === 'Soon' && days !== null ? 'Due in ' + days + ' days' : ''
  return { text: cabinetDateSource(item) + ' ' + displayDate(date), timing, tone: item.expiryState }
}

function reviewOrder(item: MedicineItem) {
  if (item.status === 'Finished') return 3
  if (item.expiryState === 'Expired') return 0
  if (item.expiryState === 'Soon') return 1
  if (item.status === 'Low') return 2
  return item.effectiveExpiryDate ? 5 : 4
}

export function shelfItems(items: MedicineItem[], filter: Shelf, search: string, person: string, order: Order) {
  const shelf = items.filter(item => Boolean(item.isHidden) === (filter === 'History'))
  return filterMedicines(shelf, search, person, filter === 'History' ? 'All' : filter).sort((a, b) => {
    const byName = a.name.localeCompare(b.name) || (a.strengthOrForm ?? '').localeCompare(b.strengthOrForm ?? '')
    if (order === 'name') return byName
    if (order === 'recent') return b.updatedAtUtc.localeCompare(a.updatedAtUtc) || byName
    if (order === 'priority' && reviewOrder(a) !== reviewOrder(b)) return reviewOrder(a) - reviewOrder(b)
    if (!a.effectiveExpiryDate || !b.effectiveExpiryDate) {
      return Number(!a.effectiveExpiryDate) - Number(!b.effectiveExpiryDate) || byName
    }
    return a.effectiveExpiryDate.localeCompare(b.effectiveExpiryDate) * (order === 'latest' ? -1 : 1) || byName
  })
}

export function matchesForScan(items: MedicineItem[], barcode: string) {
  const code = canonicalBarcode(barcode)
  return code ? items.filter(item => item.barcode && canonicalBarcode(item.barcode) === code) : []
}

// Record fields only. Never copy a recipient, dates or instructions onto another pack.
export function initialRecord(item: MedicineItem | null, barcode = ''): MedicineUpsertRequest {
  return {
    name: item?.name ?? '', status: item?.status ?? 'InStock', barcode: item?.barcode ?? (barcode || null),
    strengthOrForm: item?.strengthOrForm ?? null, category: item?.category ?? null,
    storageLocation: item?.storageLocation ?? null, manufacturerExpiryDate: item?.manufacturerExpiryDate ?? null,
    openedDate: item?.openedDate ?? null, discardAfterDate: item?.discardAfterDate ?? null,
    prescribedFor: item?.prescribedFor ?? null, prescriptionDate: item?.prescriptionDate ?? null,
    reason: item?.reason ?? null, dosage: item?.dosage ?? null, doctorInstructions: item?.doctorInstructions ?? null,
  }
}
