import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import {
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MapPin,
  NotebookText,
  RefreshCw,
  Settings,
  UserRound,
  X,
} from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { apiRequest } from '../api/client'
import type {
  CalendarDaySnapshot,
  CalendarEventSummary,
  CalendarRangeSnapshot,
  GoogleCalendarSource,
  GoogleCalendarStatus,
} from '../api/types'
import { useToast } from '../components/feedback/ToastProvider'
import { Dialog } from '../components/overlays/Dialog'
import { Drawer } from '../components/overlays/Drawer'
import { Button } from '../components/ui/Button'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import {
  buildCalendarLanes,
  getCalendarDateKey,
  getCalendarEventDate,
  getCalendarMonthCells,
  getCalendarRangeEndExclusive,
  getCalendarView,
  getCalendarViewRange,
  groupCalendarEventsByDate,
  shiftCalendarAnchor,
  type CalendarLane,
  type CalendarView,
} from '../lib/calendar-page'
import { formatEventTime, formatLongDate, getInitials } from '../lib/format'

const calendarViews: { value: CalendarView; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'tomorrow', label: 'Tomorrow' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
]

const monthEventLimit = 2

export function CalendarPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [selectedEvent, setSelectedEvent] = useState<CalendarEventSummary | null>(null)
  const [selectedMonthDate, setSelectedMonthDate] = useState<string | null>(null)
  const parentMode = useParentMode()
  const location = useLocation()
  const navigate = useNavigate()
  const [createOpen, setCreateOpen] = useState(() => parentMode.active && location.state?.create === true)
  useEffect(() => {
    if (location.state?.create) void navigate(location.pathname + location.search, { replace: true, state: null })
  }, [location, navigate])
  useEffect(() => {
    if (!parentMode.active) setCreateOpen(false)
  }, [parentMode.active])
  const view = getCalendarView(searchParams.get('view'), searchParams.get('day'))
  const anchorDate = searchParams.get('date') ?? getCalendarDateKey(new Date())
  const range = getCalendarViewRange(view, anchorDate)
  const personFilter = searchParams.get('person')?.trim() ?? ''
  const isRangeView = view === 'week' || view === 'month'
  const calendar = useQuery<CalendarDaySnapshot | CalendarRangeSnapshot>({
    queryKey: ['calendar', view, range.start, range.end],
    queryFn: async () => {
      if (isRangeView) {
        const endExclusive = getCalendarRangeEndExclusive(range)
        return apiRequest<CalendarRangeSnapshot>(`/api/calendar/range?start=${range.start}&end=${endExclusive}`)
      }
      return apiRequest<CalendarDaySnapshot>(`/api/calendar/day?date=${range.start}`)
    },
    refetchInterval: 60_000,
  })
  const connection = useQuery({
    queryKey: ['integrations', 'google-calendar'],
    queryFn: () => apiRequest<GoogleCalendarStatus>('/api/integrations/google-calendar/status'),
  })
  const writableCalendars = connection.data?.calendars.filter(
    (source) => source.enabled && (source.accessRole === 'owner' || source.accessRole === 'writer'),
  ) ?? []

  const matchingPerson = useMemo(() => {
    if (!personFilter || !calendar.data) return true
    return calendar.data.familyMembers.some((person) => namesMatch(person.name, personFilter))
      || calendar.data.events.some((event) => namesMatch(event.familyMember, personFilter))
  }, [calendar.data, personFilter])

  const filteredEvents = useMemo(() => {
    if (!calendar.data || !personFilter) return calendar.data?.events ?? []
    return calendar.data.events.filter((event) => namesMatch(event.familyMember, personFilter))
  }, [calendar.data, personFilter])

  const lanes = useMemo(() => {
    if (!calendar.data) return []
    const members = personFilter
      ? calendar.data.familyMembers.filter((person) => namesMatch(person.name, personFilter))
      : calendar.data.familyMembers
    return buildCalendarLanes(members, filteredEvents)
  }, [calendar.data, filteredEvents, personFilter])

  const chooseView = (nextView: CalendarView) => {
    const next = new URLSearchParams(searchParams)
    next.delete('day')
    next.delete('date')
    if (nextView === 'today') next.delete('view')
    else next.set('view', nextView)
    setSelectedEvent(null)
    setSelectedMonthDate(null)
    setSearchParams(next, { replace: true })
  }

  const movePeriod = (amount: -1 | 1) => {
    if (!isRangeView) return
    const next = new URLSearchParams(searchParams)
    next.set('view', view)
    next.set('date', shiftCalendarAnchor(anchorDate, view, amount))
    next.delete('day')
    setSelectedEvent(null)
    setSelectedMonthDate(null)
    setSearchParams(next, { replace: true })
  }

  const returnToCurrentPeriod = () => {
    const next = new URLSearchParams(searchParams)
    next.set('view', view)
    next.delete('date')
    next.delete('day')
    setSearchParams(next, { replace: true })
  }

  const clearPersonFilter = () => {
    const next = new URLSearchParams(searchParams)
    next.delete('person')
    setSearchParams(next, { replace: true })
  }

  const beginCreate = () => parentMode.openProtected(() => setCreateOpen(true))

  return (
    <div className={`page calendar-page calendar-page--${view}`}>
      <header className="calendar-page__header">
        <div className="calendar-page__title">
          <div>
            <h1>Calendar</h1>
            <span>{formatCalendarRangeTitle(view, range, anchorDate)}</span>
          </div>
        </div>

        <div className="calendar-page__controls">
          {isRangeView && (
            <nav className="calendar-period-navigation" aria-label={`Navigate ${view}`}>
              <button type="button" onClick={() => movePeriod(-1)} aria-label={`Previous ${view}`}>
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                onClick={returnToCurrentPeriod}
                aria-label={`Return to the current ${view}`}
              >
                Current
              </button>
              <button type="button" onClick={() => movePeriod(1)} aria-label={`Next ${view}`}>
                <ChevronRight size={18} />
              </button>
            </nav>
          )}
          <div className="calendar-day-switch" aria-label="Choose calendar view">
            {calendarViews.map((option) => (
              <button
                type="button"
                key={option.value}
                className={view === option.value ? 'calendar-day-switch__active' : ''}
                onClick={() => chooseView(option.value)}
                aria-pressed={view === option.value}
              >
                {option.label}
              </button>
            ))}
          </div>
          <Button icon={<CalendarPlus size={17} />} onClick={beginCreate}>Add event</Button>
        </div>
      </header>

      {personFilter && (
        <div className="calendar-person-filter">
          <UserRound size={15} />
          <span>Showing <strong>{personFilter}</strong></span>
          <button type="button" onClick={clearPersonFilter}><X size={15} /> Show everyone</button>
        </div>
      )}

      {calendar.isLoading ? (
        <CalendarBoardSkeleton view={view} />
      ) : calendar.isError || !calendar.data ? (
        <CalendarPageState
          icon={<RefreshCw size={27} />}
          title="The calendar could not be loaded"
          message="House Hub could not reach the calendar service. The rest of the app is unaffected."
          action={<button type="button" onClick={() => void calendar.refetch()}><RefreshCw size={15} /> Try again</button>}
        />
      ) : calendar.data.state !== 'Connected' ? (
        <CalendarPageState
          icon={<CalendarDays size={28} />}
          title={calendar.data.state === 'Unavailable' ? 'Calendar unavailable' : 'Connect your calendar'}
          message={calendar.data.state === 'Unavailable' ? 'We couldn’t get your plans. Check the connection in Settings.' : 'Choose which Google calendars to share with everyone at home.'}
          action={<Link to="/settings"><Settings size={15} /> Open Settings</Link>}
        />
      ) : !matchingPerson ? (
        <CalendarPageState
          icon={<CalendarDays size={28} />}
          title={`No calendar named ${personFilter}`}
          message="Clear this filter to see every selected calendar."
          action={<button type="button" onClick={clearPersonFilter}><X size={15} /> Clear filter</button>}
        />
      ) : calendar.data.familyMembers.length === 0 && calendar.data.events.length === 0 ? (
        <CalendarPageState
          icon={<CalendarDays size={28} />}
          title="No family calendars selected"
          message="Choose the calendars and family names you want House Hub to show."
          action={<Link to="/settings"><Settings size={15} /> Open Settings</Link>}
        />
      ) : view === 'today' || view === 'tomorrow' ? (
        <CalendarBoard lanes={lanes} day={view} onSelectEvent={setSelectedEvent} />
      ) : view === 'week' ? (
        <CalendarWeekView range={range} events={filteredEvents} onSelectEvent={setSelectedEvent} />
      ) : (
        <CalendarMonthView
          anchorDate={anchorDate}
          events={filteredEvents}
          onSelectEvent={setSelectedEvent}
          onSelectDate={setSelectedMonthDate}
        />
      )}

      <CalendarDayDialog
        date={selectedMonthDate}
        events={selectedMonthDate ? groupCalendarEventsByDate(filteredEvents).get(selectedMonthDate) ?? [] : []}
        onClose={() => setSelectedMonthDate(null)}
        onSelectEvent={(event) => {
          setSelectedMonthDate(null)
          setSelectedEvent(event)
        }}
      />
      <EventDetailsDialog event={selectedEvent} onClose={() => setSelectedEvent(null)} />
      <CalendarEventDrawer
        open={createOpen && parentMode.active}
        onClose={() => setCreateOpen(false)}
        calendars={writableCalendars}
        initialDate={range.start}
      />
    </div>
  )
}

interface CreateCalendarEventCommand {
  calendarSourceId: number
  title: string
  date: string
  time: string | null
  durationMinutes: number
  isAllDay: boolean
  description: string | null
  location: string | null
}

function CalendarEventDrawer({
  open,
  onClose,
  calendars,
  initialDate,
}: {
  open: boolean
  onClose: () => void
  calendars: GoogleCalendarSource[]
  initialDate: string
}) {
  const parentMode = useParentMode()
  const { showToast } = useToast()
  const queryClient = useQueryClient()
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(initialDate)
  const [time, setTime] = useState('09:00')
  const [duration, setDuration] = useState('60')
  const [allDay, setAllDay] = useState(false)
  const [calendarSourceId, setCalendarSourceId] = useState(String(calendars[0]?.id ?? ''))
  const [location, setLocation] = useState('')
  const [description, setDescription] = useState('')

  const save = useMutation({
    mutationFn: (command: CreateCalendarEventCommand) => apiRequest('/api/calendar/events', {
      method: 'POST',
      parentModeToken: parentMode.token,
      body: JSON.stringify(command),
    }),
    onSuccess: async () => {
      showToast(`${title.trim()} added to Google Calendar.`, 'success')
      setTitle('')
      setLocation('')
      setDescription('')
      onClose()
      await queryClient.invalidateQueries({ queryKey: ['calendar'] })
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (error) => showToast(error instanceof Error ? error.message : 'The event could not be saved.', 'error'),
  })

  const writableId = calendars.some((calendar) => String(calendar.id) === calendarSourceId)
    ? Number(calendarSourceId)
    : calendars[0]?.id ?? 0

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!title.trim() || !date || writableId === 0) return
    save.mutate({
      calendarSourceId: writableId,
      title: title.trim(),
      date,
      time: allDay ? null : time,
      durationMinutes: allDay ? 60 : Math.max(15, Number(duration) || 60),
      isAllDay: allDay,
      description: description.trim() || null,
      location: location.trim() || null,
    })
  }

  return (
    <Drawer open={open} onClose={onClose} title="Add an event" eyebrow="Google Calendar">
      {calendars.length === 0 ? (
        <div className="calendar-create-empty">
          <CalendarDays size={29} />
          <strong>Choose where to add events</strong>
          <p>In Settings, choose a Google calendar you can edit. You can still see the other calendars.</p>
          <Link to="/settings" onClick={onClose}>Open Calendar settings</Link>
        </div>
      ) : (
        <form className="stack calendar-create-form" onSubmit={submit}>
          <label className="field"><span>Event title *</span><input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Swimming class" /></label>
          <label className="field"><span>Family calendar</span><select value={writableId} onChange={(event) => setCalendarSourceId(event.target.value)}>{calendars.map((calendar) => <option key={calendar.id} value={calendar.id}>{calendar.familyMemberName} · {calendar.displayName}</option>)}</select></label>
          <div className="form-grid form-grid--2">
            <label className="field"><span>Date</span><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
            <label className="toggle-field"><input type="checkbox" checked={allDay} onChange={(event) => setAllDay(event.target.checked)} /><span><strong>All day</strong><small>No start time</small></span></label>
          </div>
          {!allDay && (
            <div className="form-grid form-grid--2">
              <label className="field"><span>Starts</span><input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label>
              <label className="field"><span>Duration</span><select value={duration} onChange={(event) => setDuration(event.target.value)}><option value="30">30 minutes</option><option value="45">45 minutes</option><option value="60">1 hour</option><option value="90">1½ hours</option><option value="120">2 hours</option></select></label>
            </div>
          )}
          <label className="field"><span>Location</span><input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Optional" /></label>
          <label className="field"><span>Event notes</span><textarea rows={4} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Anything to bring or remember?" /></label>
          <div className="drawer-form-actions">
            <Button type="submit" busy={save.isPending} disabled={!title.trim() || !date || writableId === 0} icon={<CalendarPlus size={17} />}>Save to Google Calendar</Button>
          </div>
        </form>
      )}
    </Drawer>
  )
}

function CalendarBoard({
  lanes,
  day,
  onSelectEvent,
}: {
  lanes: CalendarLane[]
  day: 'today' | 'tomorrow'
  onSelectEvent: (event: CalendarEventSummary) => void
}) {
  return (
    <section
      className={`family-calendar-board ${lanes.length === 1 ? 'family-calendar-board--focused' : ''}`}
      style={{ '--calendar-column-count': Math.min(lanes.length, 4) } as CSSProperties}
      aria-label={`${day === 'today' ? 'Today' : 'Tomorrow'} by family member`}
    >
      {lanes.map((lane, index) => (
        <motion.article
          className="calendar-lane"
          key={lane.id}
          style={{ '--person-colour': lane.colour } as CSSProperties}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.035 }}
        >
          <header className="calendar-lane__header">
            <CalendarPersonAvatar lane={lane} />
            <div>
              <h2>{lane.name}</h2>
              <span>{lane.events.length} {lane.events.length === 1 ? 'event' : 'events'}</span>
            </div>
          </header>
          <div className="calendar-lane__events">
            {lane.events.length === 0 ? (
              <div className="calendar-lane__empty">
                <CalendarDays size={22} />
                <span>Nothing on {day}.</span>
              </div>
            ) : lane.events.map((event) => (
              <CalendarEventButton event={event} key={event.id} onSelect={onSelectEvent} showNotes />
            ))}
          </div>
        </motion.article>
      ))}
    </section>
  )
}

function CalendarWeekView({
  range,
  events,
  onSelectEvent,
}: {
  range: { start: string; end: string }
  events: CalendarEventSummary[]
  onSelectEvent: (event: CalendarEventSummary) => void
}) {
  const eventsByDate = groupCalendarEventsByDate(events)
  const dates = getCalendarDates(range.start, 7)
  const today = getCalendarDateKey(new Date())

  return (
    <section className="calendar-week" aria-label="Week agenda">
      {dates.map((date, index) => {
        const dayEvents = eventsByDate.get(date) ?? []
        return (
          <article className={`calendar-week__day ${date === today ? 'calendar-week__day--today' : ''}`} key={date}>
            <header>
              <span>{formatWeekday(date)}</span>
              <strong aria-label={formatLongDate(date)}>{new Date(`${date}T12:00:00`).getDate()}</strong>
            </header>
            <div className="calendar-week__events">
              {dayEvents.length === 0 ? (
                <span className="calendar-week__empty">No events</span>
              ) : dayEvents.map((event) => (
                <CalendarEventButton event={event} key={`${event.id}-${index}`} onSelect={onSelectEvent} showPerson />
              ))}
            </div>
          </article>
        )
      })}
    </section>
  )
}

function CalendarMonthView({
  anchorDate,
  events,
  onSelectEvent,
  onSelectDate,
}: {
  anchorDate: string
  events: CalendarEventSummary[]
  onSelectEvent: (event: CalendarEventSummary) => void
  onSelectDate: (date: string) => void
}) {
  const eventsByDate = groupCalendarEventsByDate(events)
  const cells = getCalendarMonthCells(anchorDate)
  const today = getCalendarDateKey(new Date())

  return (
    <section className="calendar-month" aria-label="Month calendar">
      <div className="calendar-month__weekdays" aria-hidden="true">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <span key={day}>{day}</span>)}
      </div>
      <div className="calendar-month__grid">
        {cells.map((cell) => {
          const dayEvents = eventsByDate.get(cell.date) ?? []
          const visibleLimit = dayEvents.length > monthEventLimit ? 1 : monthEventLimit
          const visibleEvents = dayEvents.slice(0, visibleLimit)
          const overflowCount = dayEvents.length - visibleEvents.length
          return (
            <article
              className={[
                'calendar-month__day',
                !cell.isCurrentMonth ? 'calendar-month__day--outside' : '',
                cell.date === today ? 'calendar-month__day--today' : '',
              ].filter(Boolean).join(' ')}
              key={cell.date}
              aria-label={formatLongDate(cell.date)}
            >
              <button
                type="button"
                className="calendar-month__date"
                onClick={() => onSelectDate(cell.date)}
                aria-label={`Open ${formatLongDate(cell.date)}`}
              >
                <time dateTime={cell.date}>{new Date(`${cell.date}T12:00:00`).getDate()}</time>
              </button>
              <div className="calendar-month__events">
                {visibleEvents.map((event) => (
                  <CalendarEventButton event={event} key={event.id} onSelect={onSelectEvent} compact />
                ))}
                {overflowCount > 0 && (
                  <button type="button" className="calendar-month__more" onClick={() => onSelectDate(cell.date)}>
                    +{overflowCount} more
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

function CalendarDayDialog({
  date,
  events,
  onClose,
  onSelectEvent,
}: {
  date: string | null
  events: CalendarEventSummary[]
  onClose: () => void
  onSelectEvent: (event: CalendarEventSummary) => void
}) {
  if (!date) return null

  return (
    <Dialog
      open
      onClose={onClose}
      title={formatLongDate(date)}
      description={`${events.length} ${events.length === 1 ? 'event' : 'events'}`}
      className="calendar-day-agenda-dialog"
    >
      <div className="calendar-day-agenda">
        {events.length === 0 ? (
          <p>Nothing planned for this day.</p>
        ) : events.map((event) => (
          <CalendarEventButton event={event} key={event.id} onSelect={onSelectEvent} showPerson />
        ))}
      </div>
    </Dialog>
  )
}

function CalendarEventButton({
  event,
  onSelect,
  compact = false,
  showNotes = false,
  showPerson = false,
}: {
  event: CalendarEventSummary
  onSelect: (event: CalendarEventSummary) => void
  compact?: boolean
  showNotes?: boolean
  showPerson?: boolean
}) {
  const time = event.isAllDay ? 'All day' : formatEventTime(event.startsAt)
  return (
    <button
      type="button"
      className={`calendar-event ${compact ? 'calendar-event--compact' : ''}`}
      style={{ '--person-colour': event.colour } as CSSProperties}
      onClick={() => onSelect(event)}
      aria-label={`${time}, ${event.title}, ${event.familyMember}`}
    >
      <span className="calendar-event__time">{time}</span>
      <strong>{event.title}</strong>
      {showPerson && <span className="calendar-event__person">{event.familyMember}</span>}
      {event.location && !compact && <span className="calendar-event__location"><MapPin size={13} />{event.location}</span>}
      {event.description && showNotes && (
        <span className="calendar-event__note"><NotebookText size={13} />{event.description}</span>
      )}
    </button>
  )
}

function CalendarPersonAvatar({ lane }: { lane: CalendarLane }) {
  return (
    <span className="calendar-person-avatar">
      {lane.avatarUrl ? <img src={lane.avatarUrl} alt="" /> : getInitials(lane.name)}
    </span>
  )
}

function EventDetailsDialog({ event, onClose }: { event: CalendarEventSummary | null; onClose: () => void }) {
  if (!event) return null
  const time = event.isAllDay
    ? 'All day'
    : event.endsAt
      ? `${formatEventTime(event.startsAt)}–${formatEventTime(event.endsAt)}`
      : formatEventTime(event.startsAt)

  return (
    <Dialog
      open
      onClose={onClose}
      title={event.title}
      description={`${event.familyMember} · ${formatLongDate(getCalendarEventDate(event))}`}
      className="calendar-event-dialog"
    >
      <div className="calendar-event-dialog__content" style={{ '--person-colour': event.colour } as CSSProperties}>
        <div className="calendar-event-dialog__facts">
          <div><Clock3 size={19} /><span><small>When</small><strong>{time}</strong></span></div>
          <div><UserRound size={19} /><span><small>Calendar</small><strong>{event.familyMember}</strong></span></div>
          {event.location && <div><MapPin size={19} /><span><small>Where</small><strong>{event.location}</strong></span></div>}
        </div>
        {event.description ? (
          <section className="calendar-event-dialog__description">
            <span><NotebookText size={18} /></span>
            <div><small>Event notes</small><p>{event.description}</p></div>
          </section>
        ) : (
          <p className="calendar-event-dialog__empty">No description was added to this Google Calendar event.</p>
        )}
        <p className="calendar-event-dialog__source">Google Calendar remains the source of truth for this event.</p>
      </div>
    </Dialog>
  )
}

function CalendarPageState({ icon, title, message, action }: {
  icon: ReactNode
  title: string
  message: string
  action: ReactNode
}) {
  return (
    <section className="calendar-page-state">
      <span>{icon}</span>
      <h2>{title}</h2>
      <p>{message}</p>
      {action}
    </section>
  )
}

function CalendarBoardSkeleton({ view }: { view: CalendarView }) {
  const columns = view === 'week' ? 7 : 4
  return (
    <div className={`family-calendar-board calendar-board-skeleton calendar-board-skeleton--${view}`} aria-label="Loading family calendar">
      {Array.from({ length: columns }, (_, item) => (
        <div className="calendar-lane" key={item}>
          <div className="calendar-lane__header"><span className="skeleton" /><div className="skeleton" /></div>
          <div className="calendar-lane__events">
            <div className="skeleton calendar-event-skeleton" />
            <div className="skeleton calendar-event-skeleton" />
          </div>
        </div>
      ))}
    </div>
  )
}

function formatCalendarRangeTitle(
  view: CalendarView,
  range: { start: string; end: string },
  anchorDate: string,
): string {
  if (view === 'today' || view === 'tomorrow') return formatLongDate(range.start)
  if (view === 'month') {
    return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' })
      .format(new Date(`${anchorDate}T12:00:00`))
  }

  const start = new Date(`${range.start}T12:00:00`)
  const end = new Date(`${range.end}T12:00:00`)
  if (start.getMonth() === end.getMonth()) {
    return `${start.getDate()}–${end.getDate()} ${new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(end)}`
  }
  return `${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(start)}–${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(end)}`
}

function getCalendarDates(start: string, count: number): string[] {
  const date = new Date(`${start}T12:00:00`)
  return Array.from({ length: count }, (_, index) => {
    const next = new Date(date)
    next.setDate(date.getDate() + index)
    return getCalendarDateKey(next)
  })
}

function formatWeekday(date: string): string {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(new Date(`${date}T12:00:00`))
}

function namesMatch(left: string, right: string): boolean {
  return left.localeCompare(right, undefined, { sensitivity: 'base' }) === 0
}
