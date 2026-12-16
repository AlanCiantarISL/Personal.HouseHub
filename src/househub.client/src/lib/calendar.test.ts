import { describe, expect, it } from 'vitest'
import type { CalendarEventSummary } from '../api/types'
import { getAgendaPreview } from './calendar'

function event(id: string, startsAt: string): CalendarEventSummary {
  return {
    id,
    title: id,
    familyMember: 'Jamie',
    colour: '#9a9cff',
    startsAt,
    endsAt: null,
    isAllDay: false,
    location: null,
    description: null,
  }
}

describe('getAgendaPreview', () => {
  it('shows the first three events chronologically and counts anything later', () => {
    const preview = getAgendaPreview([
      event('fourth', '2026-07-21T12:00:00+02:00'),
      event('second', '2026-07-21T09:00:00+02:00'),
      event('first', '2026-07-21T08:30:00+02:00'),
      event('third', '2026-07-21T10:00:00+02:00'),
    ])

    expect(preview.visibleEvents.map((item) => item.id)).toEqual(['first', 'second', 'third'])
    expect(preview.hiddenEventCount).toBe(1)
  })

  it('does not mutate the supplied event order', () => {
    const events = [
      event('later', '2026-07-21T11:00:00+02:00'),
      event('earlier', '2026-07-21T08:00:00+02:00'),
    ]

    getAgendaPreview(events)

    expect(events.map((item) => item.id)).toEqual(['later', 'earlier'])
  })
})
