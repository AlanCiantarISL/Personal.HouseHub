import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { motion } from 'motion/react'
import {
  CalendarClock,
  Check,
  CircleAlert,
  Clock3,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react'
import { useToast } from '../components/feedback/ToastProvider'
import { Drawer } from '../components/overlays/Drawer'
import { Button } from '../components/ui/Button'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import {
  filterUpkeepTasks,
  formatDue,
  formatLastDone,
  getUpkeepTiming,
  type UpkeepFilter,
  type UpkeepKind,
  type UpkeepTask,
} from '../lib/upkeep-prototype'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'
import '../styles/upkeep-page.css'

const emptyUpkeep = (): UpkeepTask[] => []

export function UpkeepPage() {
  const sharedUpkeep = useSharedHouseholdState<UpkeepTask[]>('upkeep', emptyUpkeep)
  const tasks = sharedUpkeep.value
  const setTasks = sharedUpkeep.setValue
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<UpkeepFilter>('all')
  const [editor, setEditor] = useState<UpkeepTask | 'new' | null>(null)
  const parentMode = useParentMode()
  const { showToast } = useToast()

  const routineTasks = useMemo(() => filterUpkeepTasks(tasks, query, filter, 'routine'), [filter, query, tasks])
  const serviceTasks = useMemo(() => filterUpkeepTasks(tasks, query, filter, 'service'), [filter, query, tasks])
  const statusCounts = tasks.reduce((counts, task) => {
    counts[getUpkeepTiming(task).status] += 1
    return counts
  }, { overdue: 0, due: 0, soon: 0, ontrack: 0 })

  if (sharedUpkeep.loading) return <UpkeepPageLoading />
  if (sharedUpkeep.error) {
    return (
      <UpkeepPageState
        title="Maintenance schedules could not be loaded"
        message="House Hub could not reach the shared upkeep service. No example schedules have been substituted."
        action={<Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void sharedUpkeep.refresh()}>Try again</Button>}
      />
    )
  }

  const openProtectedEditor = (task: UpkeepTask | 'new') => {
    if (!parentMode.active) {
      showToast('Unlock Parent Mode to manage maintenance schedules.', 'info')
      parentMode.openUnlock()
      return
    }
    setEditor(task)
  }

  const markDone = (task: UpkeepTask) => {
    const now = new Date()
    now.setHours(12, 0, 0, 0)
    setTasks((current) => current.map((item) => item.id === task.id ? { ...item, lastCompleted: now.toISOString() } : item))
    showToast(`${task.name} marked done today.`, 'success')
  }

  const saveTask = (task: UpkeepTask) => {
    setTasks((current) => current.some((item) => item.id === task.id)
      ? current.map((item) => item.id === task.id ? task : item)
      : [...current, task])
    setEditor(null)
    showToast(`${task.name} schedule saved.`, 'success')
  }

  const deleteTask = (id: string) => {
    setTasks((current) => current.filter((task) => task.id !== id))
    setEditor(null)
    showToast('Maintenance task removed.', 'info')
  }

  return (
    <div className="page upkeep-page">
      <header className="upkeep-page__header">
        <div>
          <p className="eyebrow">Home maintenance</p>
          <h1>Upkeep<span className="heading-dot">.</span></h1>
          <p>Remember when household jobs were last done and surface the next one before it becomes urgent.</p>
        </div>
        <div className="upkeep-page__header-actions">
          {sharedUpkeep.saving && <span className="status-label status-label--neutral">Saving…</span>}
          <Button variant="secondary" icon={<Plus size={18} />} onClick={() => openProtectedEditor('new')}>Add task</Button>
        </div>
      </header>

      <section className="upkeep-summary" aria-label="Maintenance summary">
        <StatusSummary active={filter === 'overdue'} tone="danger" icon={<CircleAlert size={20} />} value={statusCounts.overdue} label="Overdue" onClick={() => setFilter(filter === 'overdue' ? 'all' : 'overdue')} />
        <StatusSummary active={filter === 'due'} tone="warning" icon={<CalendarClock size={20} />} value={statusCounts.due} label="Due today" onClick={() => setFilter(filter === 'due' ? 'all' : 'due')} />
        <StatusSummary active={filter === 'soon'} tone="blue" icon={<Clock3 size={20} />} value={statusCounts.soon} label="Coming up" onClick={() => setFilter(filter === 'soon' ? 'all' : 'soon')} />
        <StatusSummary active={filter === 'ontrack'} tone="green" icon={<ShieldCheck size={20} />} value={statusCounts.ontrack} label="On track" onClick={() => setFilter(filter === 'ontrack' ? 'all' : 'ontrack')} />
      </section>

      <section className="upkeep-toolbar">
        <label className="upkeep-search"><Search size={18} /><span className="sr-only">Search maintenance</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search tasks, rooms or notes" /></label>
        <div className="upkeep-filter-summary">{routineTasks.length + serviceTasks.length} scheduled items</div>
        {(query || filter !== 'all') && <button onClick={() => { setQuery(''); setFilter('all') }}>Clear view</button>}
      </section>

      {tasks.length === 0 ? (
        <section className="upkeep-empty upkeep-empty--library">
          <ShieldCheck size={34} />
          <strong>No maintenance schedules yet</strong>
          <p>Add the first recurring household job or longer-term service reminder.</p>
          <Button icon={<Plus size={17} />} onClick={() => openProtectedEditor('new')}>Add first task</Button>
        </section>
      ) : <div className="upkeep-workspace">
        <section className="upkeep-routines">
          <header><div><p className="eyebrow">Regular rhythm</p><h2>Around the house</h2></div><span>{routineTasks.length} routines</span></header>
          {routineTasks.length === 0 ? <UpkeepEmpty message="No household routines match this view." onClear={() => { setQuery(''); setFilter('all') }} /> : (
            <div className="upkeep-routine-grid">
              {routineTasks.map((task, index) => <RoutineCard key={task.id} task={task} index={index} onDone={() => markDone(task)} onEdit={() => openProtectedEditor(task)} />)}
            </div>
          )}
        </section>

        <aside className="upkeep-services">
          <header><div><p className="eyebrow">Longer cycles</p><h2>Filters & servicing</h2></div><Wrench size={20} /></header>
          {serviceTasks.length === 0 ? <UpkeepEmpty message="No servicing items match." onClear={() => { setQuery(''); setFilter('all') }} /> : (
            <div className="upkeep-service-list">
              {serviceTasks.map((task) => <ServiceRow task={task} key={task.id} onDone={() => markDone(task)} onEdit={() => openProtectedEditor(task)} />)}
            </div>
          )}
        </aside>
      </div>}

      <UpkeepEditor
        open={editor !== null}
        task={editor === 'new' ? null : editor}
        onClose={() => setEditor(null)}
        onSave={saveTask}
        onDelete={deleteTask}
      />
    </div>
  )
}

function StatusSummary({ icon, value, label, tone, active, onClick }: {
  icon: React.ReactNode
  value: number
  label: string
  tone: string
  active: boolean
  onClick: () => void
}) {
  return <button className={`upkeep-summary__item upkeep-summary__item--${tone} ${active ? 'is-active' : ''}`} onClick={onClick}><span>{icon}</span><strong>{value}</strong><small>{label}</small></button>
}

function RoutineCard({ task, index, onDone, onEdit }: { task: UpkeepTask; index: number; onDone: () => void; onEdit: () => void }) {
  const timing = getUpkeepTiming(task)
  return (
    <motion.article className={`upkeep-routine upkeep-status--${timing.status}`} initial={{ opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 8) * .03 }}>
      <header><div><span>{task.area}</span><strong>{task.name}</strong></div><button onClick={onEdit} aria-label={`Edit ${task.name}`}><Pencil size={15} /></button></header>
      <div className="upkeep-routine__timing">
        <span><small>Last done</small><strong>{formatLastDone(timing.daysAgo)}</strong></span>
        <span><small>Schedule</small><strong>Every {task.intervalDays} days</strong></span>
      </div>
      <div className={`upkeep-due upkeep-due--${timing.status}`}><span />{formatDue(timing.daysUntilDue)}</div>
      <Button variant="secondary" icon={<RefreshCw size={15} />} onClick={onDone}>Mark done today</Button>
    </motion.article>
  )
}

function ServiceRow({ task, onDone, onEdit }: { task: UpkeepTask; onDone: () => void; onEdit: () => void }) {
  const timing = getUpkeepTiming(task)
  return (
    <article className={`upkeep-service upkeep-status--${timing.status}`}>
      <button className="upkeep-service__main" onClick={onEdit}>
        <span className="upkeep-service__icon"><Wrench size={17} /></span>
        <span><strong>{task.name}</strong><small>{task.area} · every {task.intervalDays}d</small></span>
        <span className={`upkeep-service__due upkeep-service__due--${timing.status}`}>{formatDue(timing.daysUntilDue)}</span>
      </button>
      <button className="upkeep-service__done" onClick={onDone} aria-label={`Mark ${task.name} done`}><Check size={16} /></button>
    </article>
  )
}

function UpkeepEmpty({ message, onClear }: { message: string; onClear: () => void }) {
  return <div className="upkeep-empty"><ShieldCheck size={27} /><strong>{message}</strong><button onClick={onClear}>Show all schedules</button></div>
}

function UpkeepEditor({ open, task, onClose, onSave, onDelete }: {
  open: boolean
  task: UpkeepTask | null
  onClose: () => void
  onSave: (task: UpkeepTask) => void
  onDelete: (id: string) => void
}) {
  const [name, setName] = useState(task?.name ?? '')
  const [kind, setKind] = useState<UpkeepKind>(task?.kind ?? 'routine')
  const [area, setArea] = useState(task?.area ?? '')
  const [intervalDays, setIntervalDays] = useState(task?.intervalDays ?? 7)
  const [lastCompleted, setLastCompleted] = useState(toDateInputValue(task?.lastCompleted ?? new Date().toISOString()))
  const [notes, setNotes] = useState(task?.notes ?? '')

  useEffect(() => {
    setName(task?.name ?? '')
    setKind(task?.kind ?? 'routine')
    setArea(task?.area ?? '')
    setIntervalDays(task?.intervalDays ?? 7)
    setLastCompleted(toDateInputValue(task?.lastCompleted ?? new Date().toISOString()))
    setNotes(task?.notes ?? '')
  }, [open, task])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const cleanName = name.trim()
    if (!cleanName) return
    onSave({
      id: task?.id ?? `upkeep-${Date.now()}`,
      name: cleanName,
      kind,
      area: area.trim() || 'Whole house',
      intervalDays: Math.max(1, intervalDays),
      lastCompleted: fromDateInputValue(lastCompleted),
      notes: notes.trim(),
    })
  }

  return (
    <Drawer open={open} onClose={onClose} eyebrow="Maintenance schedule" title={task ? `Edit ${task.name}` : 'Add upkeep task'}>
      <form className="stack upkeep-editor" onSubmit={submit}>
        <label className="field"><span>Task name</span><input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Clean washing machine" /></label>
        <fieldset className="upkeep-kind-picker"><legend>Type</legend><button type="button" className={kind === 'routine' ? 'is-active' : ''} onClick={() => setKind('routine')}><RefreshCw size={17} /><span><strong>Household routine</strong><small>Regular jobs around the home</small></span></button><button type="button" className={kind === 'service' ? 'is-active' : ''} onClick={() => setKind('service')}><Wrench size={17} /><span><strong>Filter or service</strong><small>Longer maintenance cycles</small></span></button></fieldset>
        <label className="field"><span>Area</span><input value={area} onChange={(event) => setArea(event.target.value)} placeholder="Kitchen, heating, whole house…" /></label>
        <div className="upkeep-editor__row">
          <label className="field"><span>Repeat every</span><div className="upkeep-interval-input"><input type="number" min="1" value={intervalDays} onChange={(event) => setIntervalDays(Number(event.target.value))} /><span>days</span></div></label>
          <label className="field"><span>Last completed</span><input type="date" value={lastCompleted} onChange={(event) => setLastCompleted(event.target.value)} /></label>
        </div>
        <label className="field"><span>Helpful note</span><textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Where the replacement is kept, who to call…" /></label>
        <div className="upkeep-editor__footer">
          {task && <Button type="button" variant="ghost" icon={<Trash2 size={16} />} onClick={() => onDelete(task.id)}>Delete</Button>}
          <Button type="submit" icon={<Check size={17} />} disabled={!name.trim()}>Save schedule</Button>
        </div>
      </form>
    </Drawer>
  )
}

function toDateInputValue(isoDate: string) {
  const date = new Date(isoDate)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function fromDateInputValue(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year ?? 2026, (month ?? 1) - 1, day ?? 1, 12, 0, 0).toISOString()
}

function UpkeepPageLoading() {
  return (
    <div className="page upkeep-page" aria-busy="true">
      <div className="skeleton skeleton--heading" />
      <div className="upkeep-summary">
        <div className="skeleton skeleton--card" />
        <div className="skeleton skeleton--card" />
        <div className="skeleton skeleton--card" />
        <div className="skeleton skeleton--card" />
      </div>
      <div className="skeleton skeleton--card" />
    </div>
  )
}

function UpkeepPageState({ title, message, action }: { title: string; message: string; action?: React.ReactNode }) {
  return (
    <div className="page upkeep-page">
      <section className="upkeep-empty upkeep-empty--library">
        <CircleAlert size={32} />
        <strong>{title}</strong>
        <p>{message}</p>
        {action}
      </section>
    </div>
  )
}
