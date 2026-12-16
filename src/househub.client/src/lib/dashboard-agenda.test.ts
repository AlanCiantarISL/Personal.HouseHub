import { describe, expect, it } from 'vitest'
import type { CalendarEventSummary, FamilyMemberSummary } from '../api/types'
import { buildDashboardAgendaRows } from './dashboard-agenda'

const family: FamilyMemberSummary[] = [
  { id: 'alan', name: 'Alan', colour: '#2fa06a', avatarUrl: '/alan.jpg' },
  { id: 'jamie', name: 'Jamie', colour: '#2f8fd6', avatarUrl: '/jamie.jpg' },
]

describe('dashboard agenda rows', () => {
  it('keeps one ordered person row with independent today and tomorrow previews', () => {
    const today = [
      event('today-4', 'Alan', '13:00:00', 'Fourth'),
      event('today-2', 'alan', '09:00:00', 'Second'),
      event('today-1', 'Alan', '08:00:00', 'First'),
      event('today-3', 'ALAN', '11:00:00', 'Third'),
    ]
    const tomorrow = [event('tomorrow-1', 'Alan', '10:00:00', 'Tomorrow')]

    const rows = buildDashboardAgendaRows(family, today, tomorrow)

    expect(rows.map((row) => row.person.name)).toEqual(['Alan', 'Jamie'])
    expect(rows[0]?.today.visibleEvents.map((item) => item.title)).toEqual(['First', 'Second', 'Third'])
    expect(rows[0]?.today.hiddenEventCount).toBe(1)
    expect(rows[0]?.tomorrow.visibleEvents.map((item) => item.title)).toEqual(['Tomorrow'])
    expect(rows[1]?.today.visibleEvents).toEqual([])
  })

  it('adds an event owner missing from the family summary without mutating inputs', () => {
    const today = [event('chloe-1', 'Chloe', '12:00:00', 'Health visitor')]
    const originalFamily = structuredClone(family)
    const originalToday = structuredClone(today)

    const rows = buildDashboardAgendaRows(family, today, [])

    expect(rows.map((row) => row.person.name)).toEqual(['Alan', 'Jamie', 'Chloe'])
    expect(rows[2]?.person).toMatchObject({ colour: '#a958d1', avatarUrl: null })
    expect(rows[2]?.today.visibleEvents[0]?.title).toBe('Health visitor')
    expect(family).toEqual(originalFamily)
    expect(today).toEqual(originalToday)
  })
})

function event(id: string, familyMember: string, time: string, title: string): CalendarEventSummary {
  return {
    id,
    title,
    familyMember,
    colour: familyMember === 'Chloe' ? '#a958d1' : '#2fa06a',
    startsAt: `2026-07-22T${time}+02:00`,
    endsAt: null,
    isAllDay: false,
    location: null,
    description: null,
  }
}
