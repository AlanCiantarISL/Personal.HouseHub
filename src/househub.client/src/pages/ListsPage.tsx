import { useState, type FormEvent } from 'react'
import { Check, ClipboardList, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/overlays/Dialog'
import { ChangedList, listChange } from '../lib/list-changes'
import { createEmptyLists, hasListName, type HouseholdList, type ListTask } from '../lib/lists'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'
import '../styles/lists-page.css'

type Editor =
  | { kind: 'name'; id: string; previous?: string; text: string }
  | { kind: 'edit'; listId: string; task: ListTask; text: string }
  | { kind: 'remove'; listId: string; task: ListTask }
  | { kind: 'remove-list'; list: HouseholdList }

export function ListsPage() {
  const shared = useSharedHouseholdState<HouseholdList[]>('lists', createEmptyLists)
  const [selectedId, setSelectedId] = useState('')
  const [drafts, setDrafts] = useState<Record<string, { text: string; id: string }>>({})
  const [editor, setEditor] = useState<Editor | null>(null)
  const [message, setMessage] = useState('')
  const lists = shared.value
  const selected = lists.find(list => list.id === selectedId) ?? lists[0]
  const draft = selected && drafts[selected.id]
  const unfinished = selected?.tasks.filter(task => !task.completed) ?? []
  const completed = selected?.tasks.filter(task => task.completed) ?? []
  const duplicate = editor?.kind === 'name' && hasListName(lists, editor.text, editor.id)
  const formTitle = editor?.kind === 'name' ? editor.previous ? 'Rename list' : 'New list'
    : editor?.kind === 'edit' ? 'Edit task' : editor?.kind === 'remove' ? 'Delete task?' : 'Delete list?'

  const open = (next: Editor | null) => {
    if (shared.saving) return
    setMessage('')
    setEditor(next)
  }
  const newList = () => open({ kind: 'name', id: crypto.randomUUID(), text: '' })
  const save = async (change: Parameters<typeof listChange>[0]) => {
    if (shared.saving || shared.error) return false
    setMessage('')
    try {
      await shared.saveValue(listChange(change))
      return true
    } catch (error) {
      setMessage(error instanceof ChangedList ? error.message : 'Save not confirmed. Check the latest list before trying again.')
      return false
    }
  }

  const addTask = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected || !draft?.text.trim()) return
    const listId = selected.id
    if (await save({ kind: 'add', listId, task: { ...draft, completed: false } })) {
      setDrafts(current => {
        if (current[listId] !== draft) return current
        const next = { ...current }
        delete next[listId]
        return next
      })
    }
  }

  const submitEditor = async (event: FormEvent) => {
    event.preventDefault()
    if (!editor || duplicate || ('text' in editor && !editor.text.trim())) return
    if (await save(editor.kind === 'name' ? { ...editor, name: editor.text } : editor)) {
      if (editor.kind === 'name') setSelectedId(editor.id)
      setEditor(null)
    }
  }

  if (shared.loading) return <div className="page" aria-busy="true"><div className="skeleton skeleton--heading" /><div className="skeleton skeleton--card" /></div>

  const issue = shared.error ? 'Lists couldn’t refresh. Reconnect before saving changes.' : message
  const warning = issue && <div className="lists-error" role="alert">{issue}
    <button onClick={() => { setMessage(''); void shared.refresh() }} type="button"><RefreshCw size={16} /> Refresh</button>
  </div>
  const busy = shared.saving || !!shared.error
  return <div className="page lists-page">
    <header className="lists-head"><h1>Lists</h1><Button icon={<Plus size={19} />} onClick={newList} disabled={busy}>New list</Button></header>
    {!editor && warning}
    <div className="lists-layout">
      {lists.length > 0 && <nav className="lists-picker" aria-label="Your lists">
        {lists.map(list => <button key={list.id} type="button" aria-current={selected?.id === list.id ? 'true' : undefined} onClick={() => setSelectedId(list.id)}>
          <ClipboardList size={19} /><span>{list.name}</span><small>{list.tasks.filter(task => !task.completed).length}</small>
        </button>)}
      </nav>}
      {selected ? <section className="list-board" aria-label={selected.name + ' to-do list'}>
        <header className="list-board-heading">
          <div><h2>{selected.name}</h2><p aria-live="polite">{shared.saving ? 'Saving…' : unfinished.length + ' to do · ' + completed.length + ' done'}</p></div>
          <button type="button" aria-label={'Rename ' + selected.name + ' list'} disabled={busy}
            onClick={() => open({ kind: 'name', id: selected.id, text: selected.name, previous: selected.name })}><Pencil size={18} /></button>
          <button type="button" aria-label={'Delete ' + selected.name + ' list'} disabled={busy}
            onClick={() => open({ kind: 'remove-list', list: selected })}><Trash2 size={18} /></button>
        </header>
        {selected.tasks.length > 0 && <progress aria-label="Tasks done" max={selected.tasks.length} value={completed.length} />}
        <form className="list-add" onSubmit={addTask}>
          <input aria-label={'New task for ' + selected.name} placeholder="What needs doing?" value={draft?.text ?? ''} maxLength={500}
            onChange={event => {
              const text = event.target.value
              const id = !shared.saving && draft?.id || crypto.randomUUID()
              setDrafts(current => ({ ...current, [selected.id]: { text, id } }))
            }} enterKeyHint="done" />
          <Button type="submit" icon={<Plus size={18} />} disabled={busy || !draft?.text.trim()}>Add</Button>
        </form>
        {selected.tasks.length === 0 && <div className="lists-empty"><ClipboardList size={28} /><strong>Nothing to do yet</strong><p>Add a task for everyone to see.</p></div>}
        {unfinished.length === 0 && completed.length > 0 && <p className="list-all-done"><Check size={18} /> All done for now.</p>}
        {renderTasks(unfinished)}
        {completed.length > 0 && <details className="list-completed" open><summary>Completed ({completed.length})</summary>{renderTasks(completed)}</details>}
      </section> : !shared.error && <section className="lists-empty">
        <ClipboardList size={34} /><h2>Start a shared list</h2><p>Plan the weekend, a party or the next school day.</p>
        <Button onClick={newList} disabled={busy}>Create a list</Button>
      </section>}
    </div>

    <Dialog open={editor !== null} onClose={() => open(null)} title={formTitle} keyboardAware>
      {editor && <form className="lists-editor" onSubmit={submitEditor}>
        {'text' in editor ? <label className="field"><span>{editor.kind === 'name' ? 'List name' : 'Task'}</span>
          <input autoFocus value={editor.text} required maxLength={editor.kind === 'name' ? 80 : 500} readOnly={shared.saving}
            onChange={event => setEditor({ ...editor, text: event.target.value })} placeholder={editor.kind === 'name' ? 'e.g. Weekend' : 'What needs doing?'} />
        </label> : <p>{editor.kind === 'remove-list' ? 'Remove “' + editor.list.name + '” and all its tasks for everyone?' : 'Remove “' + editor.task.text + '” for everyone?'}</p>}
        {duplicate && <p role="alert">There is already a list with that name.</p>}
        {warning}
        <div className="lists-editor-actions">
          <Button type="button" variant="ghost" onClick={() => open(null)} disabled={shared.saving}>Cancel</Button>
          <Button type="submit" busy={shared.saving} variant={'text' in editor ? 'primary' : 'danger'}
            disabled={busy || duplicate || ('text' in editor && !editor.text.trim())}>
            {editor.kind === 'name' ? 'Save list' : editor.kind === 'edit' ? 'Save task' : editor.kind === 'remove' ? 'Delete task' : 'Delete list'}
          </Button>
        </div>
      </form>}
    </Dialog>
  </div>

  function renderTasks(tasks: ListTask[]) {
    if (!selected || !tasks.length) return null
    const listId = selected.id
    return <ul className="list-tasks">{tasks.map(task => <li key={task.id}>
      <label><input type="checkbox" checked={task.completed} disabled={busy}
        onChange={event => void save({ kind: 'toggle', listId, task, checked: event.target.checked })} /><span>{task.text}</span></label>
      <button type="button" aria-label={'Edit ' + task.text} disabled={busy} onClick={() => open({ kind: 'edit', listId, task, text: task.text })}><Pencil size={17} /></button>
      <button type="button" aria-label={'Delete ' + task.text} disabled={busy} onClick={() => open({ kind: 'remove', listId, task })}><Trash2 size={17} /></button>
    </li>)}</ul>
  }
}
