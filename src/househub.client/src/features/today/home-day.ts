import type { AttentionItem, CalendarSummary } from '../../api/types'
import type { InventoryPrototypeState } from '../../lib/inventory-prototype'
import { dateToCheck } from '../../lib/stock-dates'

export interface CabinetOverview {
  totalCount: number
  reviewCount: number
  dateCount: number
  stockCount: number
}

export function householdDate(now: Date, zone?: string) {
  // Home, the wall clock and a travelling phone should agree on which day is today.
  let timeZone = zone
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone })
  } catch {
    timeZone = undefined
  }
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', hourCycle: 'h23', timeZone,
  }).formatToParts(now)
  const part = (name: string) => parts.find(({ type }) => type === name)?.value
  const day = [part('year'), part('month'), part('day')].join('-')
  const hour = Number(part('hour'))
  const period = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
  return { day, period, timeZone }
}

export function essentials(stock: InventoryPrototypeState, day: string) {
  const cutoff = Date.parse(day)
  const dates = stock.items.filter(item => dateToCheck(item, cutoff))
  const low = stock.items.filter(item => item.quantity <= item.lowAt)
  const open = stock.shopping.filter(line => !line.checked)
  return { dates, low, open }
}

export function plannedEvents(calendar: CalendarSummary, now: Date, tomorrow: boolean) {
  return calendar.events.filter(event => tomorrow || event.isAllDay ||
    Date.parse(event.endsAt ?? event.startsAt) >= now.getTime())
    .sort((a, b) => Number(b.isAllDay) - Number(a.isAllDay) || Date.parse(a.startsAt) - Date.parse(b.startsAt))
}

// No prescription details, account data, task text or private notes on a shared wall display.
const reminderRoutes: Record<string, { to: string; label: string }> = {
  upkeep: { to: '/upkeep', label: 'Upkeep' },
  chores: { to: '/chores', label: 'Chores' },
  pet: { to: '/pet', label: 'Pet care' },
  warranty: { to: '/warranty', label: 'Warranties' },
  kids: { to: '/kids', label: 'Kids' },
}

export function homeReminders(items: AttentionItem[], showChores: boolean) {
  const seen = new Set<string>()
  return items.flatMap(item => {
    const route = reminderRoutes[item.kind]
    if (!route || (item.kind === 'chores' && !showChores) || seen.has(item.kind)) return []
    seen.add(item.kind)
    const detail = item.severity === 'urgent' ? 'Check now' :
      item.severity === 'warning' ? 'Needs a look' : 'Coming up'
    return [{ ...route, detail }]
  })
}
