import type { MedicineExpiryState, MedicineItem, MedicineStatus } from '../api/types'

export type MedicineFilter = 'All' | MedicineStatus | 'ExpiringSoon' | 'Expired' | 'Review' | 'NoDate'

export function needsMedicineReview(item: MedicineItem) {
  return item.status === 'Low' || (item.status !== 'Finished'
    && (item.expiryState === 'Expired' || item.expiryState === 'Soon'))
}

export function cabinetDateSource(item: MedicineItem) {
  if (!item.effectiveExpiryDate) return 'No date recorded'
  return item.discardAfterDate === item.effectiveExpiryDate ? 'Discard after' : 'Pack expiry'
}

export function filterMedicines(
  items: MedicineItem[],
  search: string,
  recipient: string,
  filter: MedicineFilter,
) {
  const terms = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)

  return items.filter((item) => {
    const fields = [
      item.name,
      item.strengthOrForm,
      item.category,
      item.prescribedFor,
      item.reason,
      item.storageLocation,
      item.barcode,
    ].filter(Boolean).join(' ').toLocaleLowerCase()
    const matchesSearch = terms.every((term) => fields.includes(term))

    const recipientValue = item.prescribedFor?.trim() ?? ''
    const matchesRecipient = !recipient
      || (recipient.toLocaleLowerCase() === 'everyone'
        ? !recipientValue || /\b(everyone|general household)\b/i.test(recipientValue)
        : recipient.toLocaleLowerCase() === 'kids'
          ? /\b(jamie|chloe)\b/i.test(recipientValue)
        : new RegExp(`\\b${escapeRegex(recipient)}\\b`, 'i').test(recipientValue))
    const matchesFilter = filter === 'All'
      || (filter === 'Review' && needsMedicineReview(item))
      || (filter === 'NoDate' && item.status !== 'Finished' && !item.effectiveExpiryDate)
      || (filter === 'ExpiringSoon'
        ? item.status !== 'Finished' && item.expiryState === 'Soon'
        : filter === 'Expired'
          ? item.status !== 'Finished' && item.expiryState === 'Expired'
          : item.status === filter)

    return matchesSearch && matchesRecipient && matchesFilter
  })
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function getMedicineStatusLabel(status: MedicineStatus) {
  if (status === 'InStock') return 'In stock'
  return status
}

export function getMedicineExpiryLabel(
  expiryState: MedicineExpiryState,
  daysUntilExpiry: number | null,
) {
  if (expiryState === 'None') return null
  if (expiryState === 'Expired') {
    if (daysUntilExpiry === null || daysUntilExpiry === 0) return 'Expired'
    return `Expired ${formatLargestDuration(Math.abs(daysUntilExpiry))} ago`
  }
  if (daysUntilExpiry === null) return expiryState === 'Soon' ? 'Expires soon' : null
  if (daysUntilExpiry === 0) return 'Expires today'
  if (daysUntilExpiry === 1) return 'Expires tomorrow'
  return `Expires in ${formatLargestDuration(daysUntilExpiry)}`
}

export function formatLargestDuration(days: number) {
  const wholeDays = Math.max(0, Math.floor(days))
  if (wholeDays >= 365) return pluralise(Math.floor(wholeDays / 365), 'year')
  if (wholeDays >= 30) return pluralise(Math.floor(wholeDays / 30), 'month')
  if (wholeDays >= 7) return pluralise(Math.floor(wholeDays / 7), 'week')
  return pluralise(wholeDays, 'day')
}

function pluralise(value: number, unit: string) {
  return `${value} ${unit}${value === 1 ? '' : 's'}`
}

export function toNullableText(value: string) {
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}
