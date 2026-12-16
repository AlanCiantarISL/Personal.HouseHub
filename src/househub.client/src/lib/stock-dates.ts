import type { InventoryItem } from './inventory-prototype'

const oneDay = 86_400_000

/** Treat the date on a packet as a date, not an instant in the phone's UTC offset. */
export function localCalendarDay(now = new Date()) {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
}

export function dateToCheck(item: InventoryItem, today: number) {
  if (!item.expiresOn || item.quantity <= 0) return false
  return Date.parse(item.expiresOn) - today <= 7 * oneDay
}

export function stockDateLabel(expiresOn: string, today: number) {
  const date = Date.parse(expiresOn)
  if (!Number.isFinite(date)) return 'Check date'
  const days = Math.round((date - today) / oneDay)
  if (days === 0) return 'Expires today'
  if (days === 1) return 'Expires tomorrow'
  const label = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(date)
  return (days < 0 ? 'Expired ' : 'Expires ') + label
}
