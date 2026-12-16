import { useState, type FormEvent } from 'react'
import { Check, ListTodo, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/overlays/Dialog'
import { createEmptyLists, hasListName, removeListTask, saveList, saveListTask, setTaskCompleted, type HouseholdList, type ListTask } from '../lib/lists'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'
import '../styles/lists-page.css'

export function ListsPage() {
  const shared = useSharedHouseholdState<HouseholdList[]>('lists', createEmptyLists)
  const [selectedId, setSelectedId] = useState('')
  const [draft, setDraft] = useState('')
  const [listEditor, setListEditor] = useState<{ id: string; name: string; creating: boolean } | null>(null)
  const [taskEditor, setTaskEditor] = useState<{ listId: string; task: ListTask } | null>(null)
  const [deleting, setDeleting] = useState<HouseholdList | null>(null)
  const lists = shared.value
  const selected = lists.find((list) => list.id === selectedId) ?? lists[0]
  const unfinished = selected?.tasks.filter((task) => !task.completed) ?? []
  const completed = selected?.tasks.filter((task) => task.completed) ?? []
  const duplicate = listEditor ? hasListName(lists, listEditor.name, listEditor.id) : false

  const addTask = (event: FormEvent) => {
    event.preventDefault()
    if (!selected || !draft.trim()) return
    const task = { id: crypto.randomUUID(), text: draft, completed: false }
    const listId = selected.id
    shared.setValue((current) => saveListTask(current, listId, task))
    setDraft('')
  }

  if (shared.loading) return <div className="page" aria-busy="true"><div className="skeleton skeleton--heading" /><div className="skeleton skeleton--card" /></div>
  if (shared.error) return <div className="page"><h1>Lists could not be loaded</h1><p>Your shared lists are currently unavailable.</p><Button icon={<RefreshCw size={17} />} onClick={() => void shared.refresh()}>Try again</Button></div>

  return <div className="page lists-page">
    <header className="page-heading">
      <div><p className="eyebrow">A little more organised</p><h1>Lists<span className="heading-dot">.</span></h1><p>A place for house jobs, birthday plans, and everything in between. Shared with the family.</p></div>
      <Button icon={<Plus size={18} />} onClick={() => setListEditor({ id: crypto.randomUUID(), name: '', creating: true })}>New list</Button>
    </header>
    <p className="lists-sync" role="status">{shared.saving ? 'Saving changes…' : 'Shared across your household'}</p>
    {shared.saveError && <p className="lists-error" role="alert">Changes could not be saved. Check your connection and try again. <button onClick={() => void shared.refresh()}>Reload lists</button></p>}
    <div className="lists-layout">
      <nav className="lists-picker" aria-label="Your lists">
        {lists.map((list) => {
          const remaining = list.tasks.filter((task) => !task.completed).length
          return <button key={list.id} type="button" className={selected?.id === list.id ? 'is-active' : ''} aria-current={selected?.id === list.id ? 'true' : undefined} onClick={() => { setSelectedId(list.id); setDraft('') }}>
            <ListTodo size={20} /><span>{list.name}</span><small>{remaining}</small>
          </button>
        })}
      </nav>
      {selected ? <section className="list-board" aria-label={`${selected.name} to-do list`}>
        <header className="list-board__header">
          <div><h2>{selected.name}</h2><p>{unfinished.length} to do · {completed.length} done</p></div>
          <div>
            <button type="button" className="icon-button" aria-label={`Rename ${selected.name} list`} onClick={() => setListEditor({ id: selected.id, name: selected.name, creating: false })}><Pencil size={18} /></button>
            <button type="button" className="icon-button" aria-label={`Delete ${selected.name} list`} onClick={() => setDeleting(selected)}><Trash2 size={18} /></button>
          </div>
        </header>
        <form className="list-add" onSubmit={addTask}>
          <input aria-label={`New task for ${selected.name}`} placeholder="What needs doing?" value={draft} maxLength={500} onChange={(event) => setDraft(event.target.value)} enterKeyHint="done" />
          <Button type="submit" icon={<Plus size={18} />} disabled={!draft.trim()}>Add</Button>
        </form>
        {selected.tasks.length === 0 && <div className="lists-empty"><ListTodo size={30} /><strong>A fresh list</strong><p>Add your first task above. Try “Order birthday balloons”.</p></div>}
        {unfinished.length === 0 && completed.length > 0 && <p className="list-all-done"><Check size={18} /> All done for now.</p>}
        {renderTasks(unfinished)}
        {completed.length > 0 && <details className="list-completed" open><summary>Completed ({completed.length})</summary>{renderTasks(completed)}</details>}
      </section> : <section className="lists-empty"><ListTodo size={32} /><h2>Make room for a new plan</h2><p>Create a list for anything your family needs to do.</p><Button onClick={() => setListEditor({ id: crypto.randomUUID(), name: '', creating: true })}>Create a list</Button></section>}
    </div>
    <Dialog open={listEditor !== null} onClose={() => setListEditor(null)} title={listEditor?.creating ? 'New list' : 'Rename list'} keyboardAware>
      <form className="lists-editor" onSubmit={(event) => {
        event.preventDefault()
        if (!listEditor?.name.trim() || duplicate) return
        const { id, name } = listEditor
        shared.setValue((current) => saveList(current, id, name))
        setSelectedId(id)
        setListEditor(null)
      }}>
        <label className="field"><span>List name</span><input autoFocus value={listEditor?.name ?? ''} maxLength={80} onChange={(event) => setListEditor((current) => current && { ...current, name: event.target.value })} placeholder="e.g. Summer holiday" /></label>
        {duplicate && <p role="alert">There is already a list with that name.</p>}
        <div className="lists-editor__actions"><Button type="button" variant="ghost" onClick={() => setListEditor(null)}>Cancel</Button><Button type="submit" disabled={!listEditor?.name.trim() || duplicate}>Save list</Button></div>
      </form>
    </Dialog>
    <Dialog open={taskEditor !== null} onClose={() => setTaskEditor(null)} title="Edit task" keyboardAware>
      <form className="lists-editor" onSubmit={(event) => {
        event.preventDefault()
        if (!taskEditor?.task.text.trim()) return
        const { listId, task } = taskEditor
        shared.setValue((current) => saveListTask(current, listId, task))
        setTaskEditor(null)
      }}>
        <label className="field"><span>Task</span><input autoFocus value={taskEditor?.task.text ?? ''} maxLength={500} onChange={(event) => setTaskEditor((current) => current && { ...current, task: { ...current.task, text: event.target.value } })} /></label>
        <div className="lists-editor__actions"><Button type="button" variant="ghost" onClick={() => setTaskEditor(null)}>Cancel</Button><Button type="submit" disabled={!taskEditor?.task.text.trim()}>Save task</Button></div>
      </form>
    </Dialog>
    <Dialog open={deleting !== null} onClose={() => setDeleting(null)} title="Delete list?">
      <p>Delete “{deleting?.name}” and all its tasks for everyone?</p>
      <div className="lists-editor__actions"><Button variant="ghost" onClick={() => setDeleting(null)}>Cancel</Button><Button onClick={() => {
        if (!deleting) return
        const id = deleting.id
        shared.setValue((current) => current.filter((list) => list.id !== id))
        setDeleting(null)
      }}>Delete list</Button></div>
    </Dialog>
  </div>

  function renderTasks(tasks: ListTask[]) {
    if (!selected) return null
    const listId = selected.id
    return <ul className="list-tasks">{tasks.map((task) => <li key={task.id} className={task.completed ? 'is-completed' : ''}>
      <label><input type="checkbox" checked={task.completed} onChange={(event) => {
        const checked = event.target.checked
        shared.setValue((current) => setTaskCompleted(current, listId, task.id, checked))
      }} /><span>{task.text}</span></label>
      <button type="button" className="icon-button" aria-label={`Edit ${task.text}`} onClick={() => setTaskEditor({ listId, task })}><Pencil size={16} /></button>
      <button type="button" className="icon-button" aria-label={`Delete ${task.text}`} onClick={() => shared.setValue((current) => removeListTask(current, listId, task.id))}><Trash2 size={16} /></button>
    </li>)}</ul>
  }
}
