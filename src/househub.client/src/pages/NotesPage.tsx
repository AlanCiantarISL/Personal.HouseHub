import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { motion } from 'motion/react'
import { Check, CircleAlert, Edit3, NotebookPen, Pin, PinOff, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import { useToast } from '../components/feedback/ToastProvider'
import { Drawer } from '../components/overlays/Drawer'
import { Button } from '../components/ui/Button'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import {
  filterNotes,
  formatNoteAge,
  type HouseholdNote,
  type NoteFilter,
  type NoteTone,
} from '../lib/notes-prototype'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'
import '../styles/notes-page.css'

const authors = ['Yanica', 'Alan', 'Family']
const emptyNotes = (): HouseholdNote[] => []

export function NotesPage() {
  const sharedNotes = useSharedHouseholdState<HouseholdNote[]>('notes', emptyNotes)
  const notes = sharedNotes.value
  const setNotes = sharedNotes.setValue
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<NoteFilter>('all')
  const [author, setAuthor] = useState('')
  const [editor, setEditor] = useState<HouseholdNote | 'new' | null>(null)
  const parentMode = useParentMode()
  const { showToast } = useToast()

  const visibleNotes = useMemo(() => filterNotes(notes, query, filter, author), [author, filter, notes, query])
  const noteAuthors = Array.from(new Set([...authors, ...notes.map((note) => note.author)])).filter(Boolean)

  if (sharedNotes.loading) return <NotesPageLoading />
  if (sharedNotes.error) {
    return (
      <NotesPageState
        title="The family board could not be loaded"
        message="House Hub could not reach the shared notes service. Your browser has not replaced it with sample messages."
        action={<Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void sharedNotes.refresh()}>Try again</Button>}
      />
    )
  }

  const openEditor = (note: HouseholdNote | 'new') => {
    if (note !== 'new' && !parentMode.active) {
      showToast('Unlock Parent Mode to edit an existing household note.', 'info')
      parentMode.openUnlock()
      return
    }
    setEditor(note)
  }

  const togglePinned = (note: HouseholdNote) => {
    if (!parentMode.active) {
      showToast('Unlock Parent Mode to change pinned messages.', 'info')
      parentMode.openUnlock()
      return
    }
    const now = new Date().toISOString()
    setNotes((current) => current.map((item) => item.id === note.id ? { ...item, pinned: !item.pinned, updatedAt: now } : item))
    showToast(note.pinned ? 'Note unpinned.' : 'Note pinned to the top.', 'success')
  }

  const saveNote = (note: HouseholdNote) => {
    setNotes((current) => current.some((item) => item.id === note.id)
      ? current.map((item) => item.id === note.id ? note : item)
      : [...current, note])
    setEditor(null)
    showToast(editor === 'new' ? 'Note added to the family board.' : 'Note updated.', 'success')
  }

  const deleteNote = (id: string) => {
    setNotes((current) => current.filter((note) => note.id !== id))
    setEditor(null)
    showToast('Note removed.', 'info')
  }

  return (
    <div className="page notes-page">
      <header className="notes-page__header">
        <div>
          <p className="eyebrow">Family message board</p>
          <h1>Notes<span className="heading-dot">.</span></h1>
          <p>Leave the small but important things where everyone in the house will see them.</p>
        </div>
        <div className="notes-page__header-actions">
          {sharedNotes.saving && <span className="status-label status-label--neutral">Saving…</span>}
          <Button icon={<Plus size={18} />} onClick={() => openEditor('new')}>New note</Button>
        </div>
      </header>

      <div className="notes-preview-callout"><NotebookPen size={18} /><span>Notes belong to House Hub and stay in sync anywhere the household app is opened.</span></div>

      <section className="notes-overview" aria-label="Notes summary">
        <div><strong>{notes.length}</strong><span>Messages on the board</span></div>
        <div><strong>{notes.filter((note) => note.pinned).length}</strong><span>Pinned for everyone</span></div>
        <div><NotebookPen size={21} /><span><strong>A shared memory aid</strong><small>Notes belong to House Hub and stay visible at home.</small></span></div>
      </section>

      <section className="notes-toolbar" aria-label="Filter notes">
        <label className="notes-search"><Search size={18} /><span className="sr-only">Search notes</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search the message board" /></label>
        <div className="notes-segments">
          <button className={filter === 'all' ? 'is-active' : ''} onClick={() => setFilter('all')}>All</button>
          <button className={filter === 'pinned' ? 'is-active' : ''} onClick={() => setFilter('pinned')}><Pin size={14} /> Pinned</button>
        </div>
        <label className="notes-author-filter"><span className="sr-only">Filter by author</span><select value={author} onChange={(event) => setAuthor(event.target.value)}><option value="">Everyone</option>{noteAuthors.map((name) => <option value={name} key={name}>{name}</option>)}</select></label>
      </section>

      {visibleNotes.length === 0 ? (
        <section className="notes-empty">
          <NotebookPen size={32} />
          <strong>{notes.length === 0 ? 'The family board is empty' : 'No notes match'}</strong>
          <p>{notes.length === 0 ? 'Add the first reminder, message or thought for the household.' : 'Try another search or show all messages.'}</p>
          <Button variant="secondary" onClick={() => notes.length === 0 ? openEditor('new') : (setQuery(''), setFilter('all'), setAuthor(''))}>{notes.length === 0 ? 'Add first note' : 'Clear filters'}</Button>
        </section>
      ) : (
        <section className="notes-grid" aria-label={`${visibleNotes.length} notes`}>
          {visibleNotes.map((note, index) => (
            <motion.article
              className={`note-card note-card--${note.tone} ${note.pinned ? 'note-card--pinned' : ''}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(index, 8) * .035 }}
              key={note.id}
            >
              <div className="note-card__topline">
                {note.pinned ? <span><Pin size={14} /> Pinned</span> : <span>Household note</span>}
                <div>
                  <button onClick={() => togglePinned(note)} aria-label={`${note.pinned ? 'Unpin' : 'Pin'} note`}>{note.pinned ? <PinOff size={16} /> : <Pin size={16} />}</button>
                  <button onClick={() => openEditor(note)} aria-label="Edit note"><Edit3 size={16} /></button>
                </div>
              </div>
              <button className="note-card__message" onClick={() => openEditor(note)}>{note.text}</button>
              <footer><span>— {note.author}</span><time dateTime={note.updatedAt}>{formatNoteAge(note.updatedAt)}</time></footer>
            </motion.article>
          ))}
        </section>
      )}

      <NoteEditor
        open={editor !== null}
        note={editor === 'new' ? null : editor}
        onClose={() => setEditor(null)}
        onSave={saveNote}
        onDelete={deleteNote}
      />
    </div>
  )
}

function NoteEditor({ open, note, onClose, onSave, onDelete }: {
  open: boolean
  note: HouseholdNote | null
  onClose: () => void
  onSave: (note: HouseholdNote) => void
  onDelete: (id: string) => void
}) {
  const [text, setText] = useState(note?.text ?? '')
  const [author, setAuthor] = useState(note?.author ?? 'Yanica')
  const [pinned, setPinned] = useState(note?.pinned ?? false)
  const [tone, setTone] = useState<NoteTone>(note?.tone ?? 'cream')

  useEffect(() => {
    setText(note?.text ?? '')
    setAuthor(note?.author ?? 'Yanica')
    setPinned(note?.pinned ?? false)
    setTone(note?.tone ?? 'cream')
  }, [note, open])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const message = text.trim()
    if (!message) return
    const now = new Date().toISOString()
    onSave({
      id: note?.id ?? `note-${Date.now()}`,
      text: message,
      author,
      pinned,
      tone,
      createdAt: note?.createdAt ?? now,
      updatedAt: now,
    })
  }

  return (
    <Drawer open={open} onClose={onClose} eyebrow="Family message board" title={note ? 'Edit note' : 'Leave a note'}>
      <form className="stack note-editor" onSubmit={submit}>
        <label className="field"><span>Message</span><textarea autoFocus rows={6} value={text} maxLength={400} onChange={(event) => setText(event.target.value)} placeholder="What does the family need to remember?" /></label>
        <div className="note-editor__count">{text.length}/400</div>
        <label className="field"><span>From</span><select value={author} onChange={(event) => setAuthor(event.target.value)}>{authors.map((name) => <option key={name}>{name}</option>)}</select></label>
        <fieldset className="note-tone-picker">
          <legend>Note colour</legend>
          {(['cream', 'blue', 'green', 'yellow', 'pink'] as NoteTone[]).map((value) => (
            <button type="button" className={`note-tone note-tone--${value} ${tone === value ? 'is-active' : ''}`} onClick={() => setTone(value)} aria-label={`${value} note`} key={value}>{tone === value && <Check size={15} />}</button>
          ))}
        </fieldset>
        <label className="note-editor__pin"><input type="checkbox" checked={pinned} onChange={(event) => setPinned(event.target.checked)} /><span><Pin size={17} /><strong>Pin for everyone</strong><small>Keep this message at the front of the board.</small></span></label>
        <div className="note-editor__footer">
          {note && <Button type="button" variant="ghost" icon={<Trash2 size={16} />} onClick={() => onDelete(note.id)}>Delete</Button>}
          <Button type="submit" icon={<Check size={17} />} disabled={!text.trim()}>{note ? 'Save changes' : 'Post note'}</Button>
        </div>
      </form>
    </Drawer>
  )
}

function NotesPageLoading() {
  return (
    <div className="page notes-page" aria-busy="true">
      <div className="skeleton skeleton--heading" />
      <div className="notes-grid">
        <div className="skeleton skeleton--card" />
        <div className="skeleton skeleton--card" />
        <div className="skeleton skeleton--card" />
      </div>
    </div>
  )
}

function NotesPageState({ title, message, action }: { title: string; message: string; action?: React.ReactNode }) {
  return (
    <div className="page notes-page">
      <section className="notes-empty">
        <CircleAlert size={32} />
        <strong>{title}</strong>
        <p>{message}</p>
        {action}
      </section>
    </div>
  )
}
