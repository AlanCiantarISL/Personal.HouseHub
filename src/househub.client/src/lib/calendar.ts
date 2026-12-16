import type { CalendarEventSummary } from '../api/types'

export const agendaPreviewLimit = 3

export function getAgendaPreview(events: CalendarEventSummary[], limit = agendaPreviewLimit) {
  const orderedEvents = [...events].sort((left, right) => {
    const timeDifference = Date.parse(left.startsAt) - Date.parse(right.startsAt)
    return timeDifference !== 0 ? timeDifference : left.title.localeCompare(right.title)
  })

  return {
    visibleEvents: orderedEvents.slice(0, limit),
    hiddenEventCount: Math.max(0, orderedEvents.length - limit),
  }
}
