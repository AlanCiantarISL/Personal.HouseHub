import { describe, expect, it } from 'vitest'
import type { CalendarEventSummary, FamilyMemberSummary } from '../api/types'
import {
  buildCalendarLanes,
  getCalendarDateKey,
  getCalendarMonthCells,
  getCalendarRangeEndExclusive,
  getCalendarView,
  getCalendarViewRange,
  groupCalendarEventsByDate,
  shiftCalendarAnchor,
  getRelativeCalendarDate,
} from './calendar-page'

const family: FamilyMemberSummary[] = [
  { id: 'jamie', name: 'Jamie', colour: '#2f8fd6', avatarUrl: '/jamie.png' },
  { id: 'alan', name: 'Alan', colour: '#2fa06a', avatarUrl: null },
]

function event(overrides: Partial<CalendarEventSummary>): CalendarEventSummary {
  return {
    id: 'event',
    title: 'Event',
    familyMember: 'Jamie',
    colour: '#2f8fd6',
    startsAt: '2026-07-22T09:00:00+02:00',
    endsAt: null,
    isAllDay: false,
    location: null,
    description: null,
    ...overrides,
  }
}

describe('buildCalendarLanes', () => {
  it('keeps configured people visible and sorts their events by time', () => {
    const lanes = buildCalendarLanes(family, [
      event({ id: 'later', startsAt: '2026-07-22T11:00:00+02:00' }),
      event({ id: 'earlier', startsAt: '2026-07-22T08:00:00+02:00' }),
    ])

    expect(lanes.map((lane) => lane.name)).toEqual(['Jamie', 'Alan'])
    expect(lanes[0]!.events.map((item) => item.id)).toEqual(['earlier', 'later'])
    expect(lanes[1]!.events).toEqual([])
  })

  it('adds a lane when an event does not have a configured family summary', () => {
    const lanes = buildCalendarLanes([], [event({ familyMember: 'Shared calendar' })])
    expect(lanes[0]).toMatchObject({ name: 'Shared calendar', colour: '#2f8fd6' })
  })
})

describe('calendar dates', () => {
  it('formats dates without UTC shifting', () => {
    expect(getCalendarDateKey(new Date(2026, 6, 22, 23, 30))).toBe('2026-07-22')
  })

  it('gets tomorrow relative to the supplied local date', () => {
    expect(getRelativeCalendarDate('tomorrow', new Date(2026, 6, 31, 23, 30))).toBe('2026-08-01')
  })

  it('supports legacy tomorrow links while preferring a view parameter', () => {
    expect(getCalendarView(null, 'tomorrow')).toBe('tomorrow')
    expect(getCalendarView('week', 'tomorrow')).toBe('week')
  })

  it('builds a Monday-to-Sunday week around the anchor date', () => {
    expect(getCalendarViewRange('week', '2026-07-22')).toEqual({
      start: '2026-07-20',
      end: '2026-07-26',
    })
  })

  it('builds six complete weeks for a month grid', () => {
    const cells = getCalendarMonthCells('2026-07-22')
    expect(cells).toHaveLength(42)
    expect(cells[0]).toEqual({ date: '2026-06-29', isCurrentMonth: false })
    expect(cells[41]).toEqual({ date: '2026-08-09', isCurrentMonth: false })
  })

  it('converts the visible inclusive range into the API exclusive end', () => {
    expect(getCalendarRangeEndExclusive({ start: '2026-06-29', end: '2026-08-09' })).toBe('2026-08-10')
  })

  it('moves week and month anchors by one visible period', () => {
    expect(shiftCalendarAnchor('2026-07-22', 'week', 1)).toBe('2026-07-29')
    expect(shiftCalendarAnchor('2026-07-22', 'month', -1)).toBe('2026-06-01')
  })

  it('groups events into local calendar dates and sorts them', () => {
    const grouped = groupCalendarEventsByDate([
      event({ id: 'later', startsAt: '2026-07-23T11:00:00+02:00' }),
      event({ id: 'earlier', startsAt: '2026-07-23T08:00:00+02:00' }),
    ])
    expect(grouped.get('2026-07-23')?.map((item) => item.id)).toEqual(['earlier', 'later'])
  })

  it('shows spanning events on every covered day and respects exclusive all-day ends', () => {
    const grouped = groupCalendarEventsByDate([
      event({
        id: 'trip',
        startsAt: '2026-07-22T10:00:00+02:00',
        endsAt: '2026-07-24T12:00:00+02:00',
      }),
      event({
        id: 'all-day',
        isAllDay: true,
        startsAt: '2026-07-25T00:00:00+02:00',
        endsAt: '2026-07-27T00:00:00+02:00',
      }),
    ])

    expect(['2026-07-22', '2026-07-23', '2026-07-24'].map((date) => grouped.get(date)?.[0]?.id))
      .toEqual(['trip', 'trip', 'trip'])
    expect(['2026-07-25', '2026-07-26'].map((date) => grouped.get(date)?.[0]?.id))
      .toEqual(['all-day', 'all-day'])
    expect(grouped.has('2026-07-27')).toBe(false)
  })
})
