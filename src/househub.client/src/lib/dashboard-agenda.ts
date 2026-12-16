import type { CalendarEventSummary, FamilyMemberSummary } from '../api/types'
import { getAgendaPreview } from './calendar'

export interface DashboardAgendaDay {
  visibleEvents: CalendarEventSummary[]
  hiddenEventCount: number
}

export interface DashboardAgendaRow {
  person: FamilyMemberSummary
  today: DashboardAgendaDay
  tomorrow: DashboardAgendaDay
}

export function buildDashboardAgendaRows(
  family: FamilyMemberSummary[],
  todayEvents: CalendarEventSummary[],
  tomorrowEvents: CalendarEventSummary[],
): DashboardAgendaRow[] {
  const people = [...family, ...getUnmappedPeople(family, todayEvents, tomorrowEvents)]

  return people.map((person) => ({
    person,
    today: getAgendaPreview(todayEvents.filter((event) => namesMatch(event.familyMember, person.name))),
    tomorrow: getAgendaPreview(tomorrowEvents.filter((event) => namesMatch(event.familyMember, person.name))),
  }))
}

function getUnmappedPeople(
  family: FamilyMemberSummary[],
  todayEvents: CalendarEventSummary[],
  tomorrowEvents: CalendarEventSummary[],
) {
  const knownNames = new Set(family.map((person) => normalizeName(person.name)))
  const unmapped = new Map<string, FamilyMemberSummary>()

  for (const event of [...todayEvents, ...tomorrowEvents]) {
    const key = normalizeName(event.familyMember)
    if (!key || knownNames.has(key) || unmapped.has(key)) continue
    unmapped.set(key, {
      id: `calendar-unmapped-${key}`,
      name: event.familyMember,
      colour: event.colour,
      avatarUrl: null,
    })
  }

  return [...unmapped.values()]
}

function namesMatch(left: string, right: string) {
  return normalizeName(left) === normalizeName(right)
}

function normalizeName(value: string) {
  return value.trim().toLocaleLowerCase()
}
