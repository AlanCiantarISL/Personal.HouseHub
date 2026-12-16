import type { CalendarEventSummary, FamilyMemberSummary } from '../api/types'

export interface CalendarLane {
  id: string
  name: string
  colour: string
  avatarUrl: string | null
  events: CalendarEventSummary[]
}

export type CalendarView = 'today' | 'tomorrow' | 'week' | 'month'

export interface CalendarDateRange {
  start: string
  end: string
}

export interface CalendarMonthCell {
  date: string
  isCurrentMonth: boolean
}

export function buildCalendarLanes(
  familyMembers: FamilyMemberSummary[],
  events: CalendarEventSummary[],
): CalendarLane[] {
  const lanes = new Map<string, CalendarLane>()

  for (const person of familyMembers) {
    lanes.set(normaliseName(person.name), {
      id: person.id,
      name: person.name,
      colour: person.colour,
      avatarUrl: person.avatarUrl,
      events: [],
    })
  }

  for (const event of events) {
    const key = normaliseName(event.familyMember)
    const lane = lanes.get(key) ?? {
      id: `event-${key}`,
      name: event.familyMember,
      colour: event.colour,
      avatarUrl: null,
      events: [],
    }

    lane.events.push(event)
    lanes.set(key, lane)
  }

  return [...lanes.values()].map((lane) => ({
    ...lane,
    events: [...lane.events].sort((left, right) => {
      const timeDifference = Date.parse(left.startsAt) - Date.parse(right.startsAt)
      return timeDifference !== 0 ? timeDifference : left.title.localeCompare(right.title)
    }),
  }))
}

export function getCalendarDateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getRelativeCalendarDate(day: 'today' | 'tomorrow', now = new Date()): string {
  const date = new Date(now)
  date.setHours(12, 0, 0, 0)
  if (day === 'tomorrow') date.setDate(date.getDate() + 1)
  return getCalendarDateKey(date)
}

export function getCalendarView(value: string | null, legacyDay: string | null): CalendarView {
  if (value === 'tomorrow' || value === 'week' || value === 'month') return value
  return legacyDay === 'tomorrow' ? 'tomorrow' : 'today'
}

export function getCalendarViewRange(
  view: CalendarView,
  anchorDate?: string,
  now = new Date(),
): CalendarDateRange {
  if (view === 'today' || view === 'tomorrow') {
    const date = getRelativeCalendarDate(view, now)
    return { start: date, end: date }
  }

  const anchor = parseCalendarDate(anchorDate) ?? atLocalNoon(now)

  if (view === 'week') {
    const start = startOfCalendarWeek(anchor)
    return { start: getCalendarDateKey(start), end: getCalendarDateKey(addCalendarDays(start, 6)) }
  }

  const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12)
  const start = startOfCalendarWeek(firstOfMonth)
  return { start: getCalendarDateKey(start), end: getCalendarDateKey(addCalendarDays(start, 41)) }
}

export function getCalendarMonthCells(anchorDate: string, now = new Date()): CalendarMonthCell[] {
  const anchor = parseCalendarDate(anchorDate) ?? atLocalNoon(now)
  const month = anchor.getMonth()
  const { start } = getCalendarViewRange('month', getCalendarDateKey(anchor), now)
  const firstCell = parseCalendarDate(start)!

  return Array.from({ length: 42 }, (_, index) => {
    const date = addCalendarDays(firstCell, index)
    return { date: getCalendarDateKey(date), isCurrentMonth: date.getMonth() === month }
  })
}

export function getCalendarRangeEndExclusive(range: CalendarDateRange): string {
  const end = parseCalendarDate(range.end)
  if (!end) throw new Error('The calendar range end is not a valid date.')
  return getCalendarDateKey(addCalendarDays(end, 1))
}

export function groupCalendarEventsByDate(
  events: CalendarEventSummary[],
): Map<string, CalendarEventSummary[]> {
  const groups = new Map<string, CalendarEventSummary[]>()

  for (const event of [...events].sort(compareCalendarEvents)) {
    const startsAt = new Date(event.startsAt)
    if (Number.isNaN(startsAt.getTime())) continue

    const endsAt = event.endsAt ? new Date(event.endsAt) : startsAt
    const lastCoveredInstant = Number.isNaN(endsAt.getTime()) || endsAt <= startsAt
      ? startsAt
      : new Date(endsAt.getTime() - 1)
    const firstDate = atLocalNoon(startsAt)
    const lastDate = atLocalNoon(lastCoveredInstant)

    for (let date = firstDate; date <= lastDate; date = addCalendarDays(date, 1)) {
      const key = getCalendarDateKey(date)
      groups.set(key, [...(groups.get(key) ?? []), event])
    }
  }

  return groups
}

export function shiftCalendarAnchor(anchorDate: string, view: 'week' | 'month', amount: -1 | 1): string {
  const anchor = parseCalendarDate(anchorDate) ?? atLocalNoon(new Date())

  if (view === 'week') return getCalendarDateKey(addCalendarDays(anchor, amount * 7))

  return getCalendarDateKey(new Date(anchor.getFullYear(), anchor.getMonth() + amount, 1, 12))
}

export function getCalendarEventDate(event: CalendarEventSummary): string {
  return getCalendarDateKey(new Date(event.startsAt))
}

function compareCalendarEvents(left: CalendarEventSummary, right: CalendarEventSummary): number {
  const timeDifference = Date.parse(left.startsAt) - Date.parse(right.startsAt)
  return timeDifference !== 0 ? timeDifference : left.title.localeCompare(right.title)
}

function parseCalendarDate(value?: string): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year!, month! - 1, day!, 12)
  return getCalendarDateKey(date) === value ? date : null
}

function atLocalNoon(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate(), 12)
}

function addCalendarDays(value: Date, days: number): Date {
  const result = atLocalNoon(value)
  result.setDate(result.getDate() + days)
  return result
}

function startOfCalendarWeek(value: Date): Date {
  const result = atLocalNoon(value)
  const mondayOffset = (result.getDay() + 6) % 7
  result.setDate(result.getDate() - mondayOffset)
  return result
}

function normaliseName(name: string): string {
  return name.trim().toLocaleLowerCase()
}
