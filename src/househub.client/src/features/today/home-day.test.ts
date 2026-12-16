import { describe, expect, it } from 'vitest'
import { homeReminders, householdDate, plannedEvents } from './home-day'
import type { AttentionItem, CalendarEventSummary, CalendarSummary } from '../../api/types'

describe('House Hub wall display', () => {
  it('uses the house time zone, including after a UTC date change and in summer', () => {
    expect(householdDate(new Date('2026-12-16T23:30:00Z'), 'Europe/Malta')).toMatchObject({ day: '2026-12-17', period: 'morning' })
    expect(householdDate(new Date('2026-07-14T16:30:00Z'), 'Europe/Malta').period).toBe('evening')
    expect(householdDate(new Date(), 'invalid').timeZone).toBeUndefined()
  })

  it('collapses task types and never copies a medicine, private note or disabled chore to the wall', () => {
    const items = ['medicine', 'upkeep', 'upkeep', 'chores', 'unknown'].map(kind => ({
      id: 'fixture', kind, title: 'Private', detail: 'Private', destination: 'Private', severity: 'warning',
    })) as AttentionItem[]
    expect(homeReminders(items, false)).toEqual([{ to: '/upkeep', label: 'Upkeep', detail: 'Needs a look' }])
  })

  it('keeps ongoing and all-day plans without making finished events look upcoming', () => {
    const now = new Date('2026-12-16T12:15:00Z')
    const event = (id: string, endsAt: string, isAllDay = false) => ({
      id, startsAt: '2026-12-16T09:00:00Z', endsAt, isAllDay,
    } as CalendarEventSummary)
    const day = { events: [event('past', '2026-12-16T11:00:00Z'), event('ongoing', '2026-12-16T14:00:00Z'),
      event('all day', '2026-12-16T16:00:00Z', true)] } as CalendarSummary
    expect(plannedEvents(day, now, false).map(e => e.id)).toEqual(['all day', 'ongoing'])
  })
})
