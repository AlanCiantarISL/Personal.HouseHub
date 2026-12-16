import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { motion } from 'motion/react'
import {
  CalendarDays,
  Check,
  ClipboardCheck,
  Pencil,
  Plus,
  Repeat2,
  Trash2,
  UserRound,
} from 'lucide-react'
import { useToast } from '../components/feedback/ToastProvider'
import { Dialog } from '../components/overlays/Dialog'
import { Drawer } from '../components/overlays/Drawer'
import { Button } from '../components/ui/Button'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import {
  deleteChore,
  getDueLabel,
  createEmptyChoresState,
  refreshRecurringChores,
  toDateKey,
  toggleChore,
  upsertChore,
  type ChorePerson,
  type ChoreRecurrence,
  type ChoresState,
  type HouseholdChore,
} from '../lib/chores-store'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'
import '../styles/chores.css'

type ChoreView = 'today' | 'all'

export function ChoresPage() {
  const choresStore = useSharedHouseholdState<ChoresState>('chores', createEmptyChoresState)
  const state = useMemo(() => refreshRecurringChores(choresStore.value), [choresStore.value])
  const setState = choresStore.setValue
  const [view, setView] = useState<ChoreView>('today')
  const [editor, setEditor] = useState<HouseholdChore | 'new' | null>(null)
  const parentMode = useParentMode()
  const { showToast } = useToast()
  const todayKey = toDateKey(new Date())

  useEffect(() => {
    if (!choresStore.loading && state !== choresStore.value) setState(state)
  }, [choresStore.loading, choresStore.value, setState, state])

  const visibleChores = useMemo(() => state.chores
    .filter((chore) => view === 'all' || chore.dueDate <= todayKey)
    .sort((left, right) => Number(left.completed) - Number(right.completed) || left.dueDate.localeCompare(right.dueDate)),
  [state.chores, todayKey, view])

  const doneCount = visibleChores.filter((chore) => chore.completed).length
  const openEditor = (chore: HouseholdChore | 'new') => {
    if (!parentMode.active) {
      showToast('Unlock Parent Mode to assign or edit chores.', 'info')
      parentMode.openUnlock()
      return
    }
    setEditor(chore)
  }

  const toggle = (chore: HouseholdChore) => {
    setState((current) => toggleChore(current, chore.id))
    showToast(chore.completed ? 'Chore put back on the list.' : 'Chore completed.', 'success')
  }

  return (
    <div className="page chores-page">
      <header className="chores-header">
        <div>
          <p className="eyebrow">Household jobs</p>
          <div className="chores-header__title"><h1>Chores<span className="heading-dot">.</span></h1><span>{formatToday()}</span></div>
          <p>See who is doing what without turning everyday jobs into a complicated project.</p>
        </div>
        <Button icon={<Plus size={18} />} onClick={() => openEditor('new')}>Assign chore</Button>
      </header>

      <section className="chores-overview">
        <div className="chores-progress">
          <span><ClipboardCheck size={20} /></span>
          <div><strong>{doneCount} of {visibleChores.length} done</strong><small>{view === 'today' ? 'Today and overdue' : 'Across all chores'}</small></div>
          <div className="chores-progress__track"><motion.span animate={{ width: visibleChores.length ? `${Math.round(doneCount / visibleChores.length * 100)}%` : '0%' }} /></div>
        </div>
        <div className="chores-view-switch" aria-label="Choose chores view">
          <button type="button" className={view === 'today' ? 'is-active' : ''} onClick={() => setView('today')}>Today</button>
          <button type="button" className={view === 'all' ? 'is-active' : ''} onClick={() => setView('all')}>All chores</button>
        </div>
      </section>

      <section className="chores-board" style={{ '--chore-column-count': state.people.length } as CSSProperties}>
        {state.people.map((person, index) => {
          const chores = visibleChores.filter((chore) => chore.assigneeId === person.id)
          return (
            <motion.article className="chore-lane" style={{ '--person-colour': person.colour } as CSSProperties} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.035 }} key={person.id}>
              <PersonHeader person={person} done={chores.filter((chore) => chore.completed).length} total={chores.length} />
              <div className="chore-lane__list">
                {chores.length === 0 ? (
                  <div className="chore-lane__empty"><Check size={21} /><span>Nothing here.</span></div>
                ) : chores.map((chore) => (
                  <ChoreCard chore={chore} onToggle={() => toggle(chore)} onEdit={() => openEditor(chore)} key={chore.id} />
                ))}
              </div>
            </motion.article>
          )
        })}
      </section>

      {!choresStore.loading && state.chores.length === 0 && (
        <button className="chores-empty" type="button" onClick={() => openEditor('new')}>
          <ClipboardCheck size={30} />
          <strong>No household jobs assigned</strong>
          <span>Add only the recurring jobs that are genuinely easier when everyone can see who owns them.</span>
        </button>
      )}

      {editor && (
        <ChoreEditor
          chore={editor === 'new' ? null : editor}
          people={state.people}
          onClose={() => setEditor(null)}
          onSave={(chore) => {
            setState((current) => upsertChore(current, chore))
            setEditor(null)
            showToast(editor === 'new' ? 'Chore assigned.' : 'Chore updated.', 'success')
          }}
          onDelete={(choreId) => {
            setState((current) => deleteChore(current, choreId))
            setEditor(null)
            showToast('Chore deleted.', 'success')
          }}
        />
      )}
    </div>
  )
}

function PersonHeader({ person, done, total }: { person: ChorePerson; done: number; total: number }) {
  return (
    <header className="chore-lane__header">
      <span className="chore-person-avatar">{person.avatarUrl ? <img src={person.avatarUrl} alt="" /> : person.name.charAt(0)}</span>
      <div><h2>{person.name}</h2><span>{done}/{total} done</span></div>
    </header>
  )
}

function ChoreCard({ chore, onToggle, onEdit }: { chore: HouseholdChore; onToggle: () => void; onEdit: () => void }) {
  const due = getDueLabel(chore.dueDate)
  const overdue = chore.dueDate < toDateKey(new Date()) && !chore.completed
  return (
    <article className={`chore-card ${chore.completed ? 'chore-card--done' : ''} ${overdue ? 'chore-card--overdue' : ''}`}>
      <button type="button" className="chore-card__check" onClick={onToggle} aria-label={`${chore.completed ? 'Mark incomplete' : 'Complete'} ${chore.title}`}>
        {chore.completed && <Check size={16} />}
      </button>
      <button type="button" className="chore-card__body" onClick={onToggle}>
        <strong>{chore.title}</strong>
        <span className="chore-card__meta"><span className={overdue ? 'is-overdue' : ''}><CalendarDays size={12} />{due}</span>{chore.recurrence !== 'Once' && <span><Repeat2 size={12} />{chore.recurrence}</span>}</span>
        {chore.note && <small>{chore.note}</small>}
      </button>
      <button type="button" className="chore-card__edit" onClick={onEdit} aria-label={`Edit ${chore.title}`}><Pencil size={14} /></button>
    </article>
  )
}

function ChoreEditor({
  chore,
  people,
  onClose,
  onSave,
  onDelete,
}: {
  chore: HouseholdChore | null
  people: ChorePerson[]
  onClose: () => void
  onSave: (chore: HouseholdChore) => void
  onDelete: (id: string) => void
}) {
  const [title, setTitle] = useState(chore?.title ?? '')
  const [assigneeId, setAssigneeId] = useState(chore?.assigneeId ?? people[0]?.id ?? '')
  const [dueDate, setDueDate] = useState(chore?.dueDate ?? toDateKey(new Date()))
  const [recurrence, setRecurrence] = useState<ChoreRecurrence>(chore?.recurrence ?? 'Once')
  const [note, setNote] = useState(chore?.note ?? '')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!title.trim()) {
      setError('Enter a short chore name.')
      return
    }
    if (!assigneeId) {
      setError('Choose who is responsible.')
      return
    }
    onSave({
      id: chore?.id ?? `chore-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      title: title.trim(), assigneeId, dueDate, recurrence,
      completed: chore?.completed ?? false, note: note.trim(),
    })
  }

  return (
    <>
      <Drawer open onClose={onClose} title={chore ? 'Edit chore' : 'Assign a chore'} eyebrow="Household jobs">
        <form className="chore-editor" onSubmit={submit}>
          <label className="field"><span>Chore *</span><input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder="What needs doing?" /></label>
          <label className="field"><span>Assigned to</span><select value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)}>{people.map((person) => <option value={person.id} key={person.id}>{person.name}</option>)}</select></label>
          <div className="chore-editor__row">
            <label className="field"><span>Due</span><input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
            <label className="field"><span>Repeats</span><select value={recurrence} onChange={(event) => setRecurrence(event.target.value as ChoreRecurrence)}><option>Once</option><option>Daily</option><option>Weekly</option><option>Monthly</option></select></label>
          </div>
          <label className="field"><span>Helpful note</span><textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional detail" /></label>
          {error && <p className="chore-editor__error">{error}</p>}
          <div className="chore-editor__hint"><UserRound size={18} /><p><strong>Simple ownership</strong><span>Chores stay visible to the household. Parent Mode protects assignments and edits.</span></p></div>
          <footer className="chore-editor__footer">
            {chore ? <Button type="button" variant="ghost" icon={<Trash2 size={16} />} onClick={() => setDeleteOpen(true)}>Delete</Button> : <span />}
            <div><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit">{chore ? 'Save changes' : 'Assign chore'}</Button></div>
          </footer>
        </form>
      </Drawer>
      <Dialog open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Delete chore?" description={chore?.title} className="chore-delete-dialog">
        <div className="chore-delete-confirmation"><p>This removes the chore from the board. You can mark it complete instead if you want to keep it.</p><div><Button variant="secondary" onClick={() => setDeleteOpen(false)}>Keep chore</Button><Button variant="danger" icon={<Trash2 size={16} />} onClick={() => chore && onDelete(chore.id)}>Delete</Button></div></div>
      </Dialog>
    </>
  )
}

function formatToday() {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }).format(new Date())
}
