export interface ListTask {
  id: string
  text: string
  completed: boolean
}

export interface HouseholdList {
  id: string
  name: string
  tasks: ListTask[]
}

export const cleanListText = (value: string) => value.trim().replace(/\s+/g, ' ')

export function createEmptyLists(): HouseholdList[] { return [] }

export function hasListName(lists: HouseholdList[], name: string, exceptId?: string) {
  const clean = cleanListText(name).toLocaleLowerCase()
  return lists.some((list) => list.id !== exceptId && list.name.toLocaleLowerCase() === clean)
}

export function saveList(lists: HouseholdList[], id: string, name: string): HouseholdList[] {
  const clean = cleanListText(name)
  if (!clean || hasListName(lists, clean, id)) return lists
  return lists.some((list) => list.id === id)
    ? lists.map((list) => list.id === id ? { ...list, name: clean } : list)
    : [...lists, { id, name: clean, tasks: [] }]
}

export function saveListTask(lists: HouseholdList[], listId: string, task: ListTask): HouseholdList[] {
  const text = cleanListText(task.text)
  if (!text) return lists
  return lists.map((list) => list.id !== listId ? list : {
    ...list,
    tasks: list.tasks.some((item) => item.id === task.id)
      ? list.tasks.map((item) => item.id === task.id ? { ...item, text } : item)
      : [...list.tasks, { ...task, text }],
  })
}

export function setTaskCompleted(lists: HouseholdList[], listId: string, taskId: string, completed: boolean) {
  return lists.map((list) => list.id !== listId ? list : {
    ...list,
    tasks: list.tasks.map((task) => task.id === taskId ? { ...task, completed } : task),
  })
}

export function removeListTask(lists: HouseholdList[], listId: string, taskId: string) {
  return lists.map((list) => list.id !== listId ? list : {
    ...list, tasks: list.tasks.filter((task) => task.id !== taskId),
  })
}
