import { useState } from 'react'
import { ArrowUpRight, CalendarDays, Check, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { DashboardSnapshot } from '../../api/types'
import { plannedEvents } from './home-day'

type Props = { data?: DashboardSnapshot; error: boolean; now: Date; timeZone?: string; retry: () => void }

export function FamilyAgenda({ data, error, now, timeZone, retry }: Props) {
  const [tomorrow, setTomorrow] = useState(false)
  const day = tomorrow ? data?.tomorrow : data?.today
  const destination = tomorrow ? '/calendar?day=tomorrow' : '/calendar'
  const events = day ? plannedEvents(day, now, tomorrow) : []
  const hidden = Math.max(events.length - 3, 0) + (day?.additionalEventCount ?? 0)
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone })
  return <section className="today-panel today-agenda" aria-label="Family calendar">
    <div className="today-panel-head">
      <h2><Link to={destination}>Calendar <ArrowUpRight size={18} /></Link></h2>
      <div className="today-toggle" role="group" aria-label="Show plans for">
        <button type="button" aria-pressed={!tomorrow} onClick={() => setTomorrow(false)}>Today</button>
        <button type="button" aria-pressed={tomorrow} onClick={() => setTomorrow(true)}>Tomorrow</button>
      </div>
    </div>
    {error || day?.state === 'Unavailable' ? <div className="today-message" role="status">
      <p>Calendar unavailable. Plans may be out of date.</p><button onClick={retry}>Try again</button>
    </div> : !day ? <p className="today-loading">Checking the calendar…</p> :
    day.state !== 'Connected' ? <div className="today-message">
      <CalendarDays size={26} />
      <strong>Bring your plans together</strong>
      <Link to="/settings">Set up the family calendar <ChevronRight size={16} /></Link>
    </div> : <>
      {!day.isLiveData && <small className="today-stale">Showing the last calendar update</small>}
      {events.length > 0 ? <ol className="today-events">
        {events.slice(0, 3).map((event) => <li key={event.id}>
          <Link to={destination}>
            <time dateTime={event.startsAt}>{event.isAllDay ? 'All day' : time.format(new Date(event.startsAt))}</time>
            <i aria-hidden="true" />
            <strong>{event.title}</strong>
            <ChevronRight size={17} />
          </Link>
        </li>)}
      </ol> : !hidden && <div className="today-message">
        <Check size={26} /><strong>{tomorrow ? 'No plans tomorrow' : 'Nothing else scheduled today'}</strong>
        <Link to={destination}>Open calendar <ChevronRight size={16} /></Link>
      </div>}
      {hidden > 0 && <Link className="today-more" to={destination}>{hidden} more on the calendar <ChevronRight size={16} /></Link>}
    </>}
  </section>
}
