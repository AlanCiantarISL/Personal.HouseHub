import { cleanListText, hasListName, removeListTask, saveList, saveListTask, setTaskCompleted, type HouseholdList, type ListTask } from './lists'

type Change =
  | { kind: 'name'; id: string; previous?: string; name: string }
  | { kind: 'remove-list'; list: HouseholdList }
  | { kind: 'add'; listId: string; task: ListTask }
  | { kind: 'edit'; listId: string; task: ListTask; text: string }
  | { kind: 'toggle'; listId: string; task: ListTask; checked: boolean }
  | { kind: 'remove'; listId: string; task: ListTask }

export class ChangedList extends Error {
  constructor() { super('The list changed on another device. Close and check the latest version first.') }
}

// Replaying an intent against the latest document is safe; replaying a stale
// snapshot isn't. A rename can coexist with a tick, but must never recreate a task.
export function listChange(change: Change) {
  return (lists: HouseholdList[]): HouseholdList[] => {
    if (change.kind === 'name') {
      const current = lists.find(list => list.id === change.id)
      if (current?.name === cleanListText(change.name)) return lists
      if (current?.name !== change.previous || hasListName(lists, change.name, change.id)) throw new ChangedList()
      return saveList(lists, change.id, change.name)
    }
    if (change.kind === 'remove-list') {
      const current = lists.find(list => list.id === change.list.id)
      if (!current) return lists
      if (current.name !== change.list.name || current.tasks.length !== change.list.tasks.length ||
        current.tasks.some((task, index) => !sameTask(task, change.list.tasks[index]!))) throw new ChangedList()
      return lists.filter(list => list.id !== current.id)
    }
    const list = lists.find(list => list.id === change.listId)
    if (!list) throw new ChangedList()
    const old = change.task
    const task = list.tasks.find(item => item.id === old.id)
    if (change.kind === 'add') {
      if (!task) return saveListTask(lists, list.id, old)
      if (task.text === cleanListText(old.text)) return lists
      throw new ChangedList()
    }
    if (change.kind === 'remove') {
      if (!task) return lists
      if (!sameTask(task, old)) throw new ChangedList()
      return removeListTask(lists, list.id, old.id)
    }
    if (!task || task.text !== old.text) throw new ChangedList()
    if (change.kind === 'toggle') return task.completed === change.checked ? lists : setTaskCompleted(lists, list.id, old.id, change.checked)
    return saveListTask(lists, list.id, { ...task, text: change.text })
  }
}

function sameTask(a: ListTask, b: ListTask) {
  return a.id === b.id && a.text === b.text && a.completed === b.completed
}
