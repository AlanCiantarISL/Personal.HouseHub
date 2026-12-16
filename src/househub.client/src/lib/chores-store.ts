export type ChoreRecurrence = 'Once' | 'Daily' | 'Weekly' | 'Monthly'

export interface ChorePerson {
  id: string
  name: string
  colour: string
  avatarUrl: string | null
}

export interface HouseholdChore {
  id: string
  title: string
  assigneeId: string
  dueDate: string
  recurrence: ChoreRecurrence
  completed: boolean
  note: string
}

export interface ChoresState {
  version: 1
  people: ChorePerson[]
  chores: HouseholdChore[]
}

export const choresStorageKey = 'househub.chores.v1'

export function createDefaultChoresState(today = new Date()): ChoresState {
  const todayKey = toDateKey(today)
  const tomorrowKey = toDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1))
  return {
    version: 1,
    people: [
      { id: 'alan', name: 'Alan', colour: '#de5b50', avatarUrl: '/demo/family/alan.png' },
      { id: 'yanica', name: 'Yanica', colour: '#a958d1', avatarUrl: '/demo/family/yanica.png' },
      { id: 'jamie', name: 'Jamie', colour: '#6c77e8', avatarUrl: '/demo/family/jamie.png' },
      { id: 'chloe', name: 'Chloe', colour: '#e55d8f', avatarUrl: '/demo/family/chloe.png' },
    ],
    chores: [
      { id: 'chore-plants', title: 'Water the plants', assigneeId: 'alan', dueDate: todayKey, recurrence: 'Weekly', completed: false, note: '' },
      { id: 'chore-bins', title: 'Put recycling out', assigneeId: 'alan', dueDate: tomorrowKey, recurrence: 'Weekly', completed: false, note: 'Blue bag and cardboard' },
      { id: 'chore-laundry', title: 'Put a wash on', assigneeId: 'yanica', dueDate: todayKey, recurrence: 'Daily', completed: true, note: '' },
      { id: 'chore-bags', title: 'Prepare tomorrow’s bags', assigneeId: 'yanica', dueDate: todayKey, recurrence: 'Daily', completed: false, note: '' },
      { id: 'chore-jamie-toys', title: 'Put toys away', assigneeId: 'jamie', dueDate: todayKey, recurrence: 'Daily', completed: false, note: 'Before bedtime' },
      { id: 'chore-jamie-table', title: 'Help set the table', assigneeId: 'jamie', dueDate: todayKey, recurrence: 'Daily', completed: true, note: '' },
      { id: 'chore-chloe-blocks', title: 'Blocks in the basket', assigneeId: 'chloe', dueDate: todayKey, recurrence: 'Daily', completed: false, note: 'With a grown-up' },
    ],
  }
}

export function createEmptyChoresState(): ChoresState {
  const { people } = createDefaultChoresState()
  return { version: 1, people, chores: [] }
}

export function isMeaningfulLegacyChoresState(value: ChoresState): boolean {
  if (value?.version !== 1 || !Array.isArray(value.people) || !Array.isArray(value.chores)) return false
  const defaults = createDefaultChoresState()
  const defaultIds = new Set(defaults.chores.map((chore) => chore.id))
  if (value.chores.some((chore) => !defaultIds.has(chore.id))) return true
  if (value.chores.length !== defaults.chores.length) return true
  return value.chores.some((chore) => {
    const original = defaults.chores.find((candidate) => candidate.id === chore.id)
    return !original
      || chore.title !== original.title
      || chore.assigneeId !== original.assigneeId
      || chore.recurrence !== original.recurrence
      || chore.note !== original.note
      || chore.completed !== original.completed
  })
}

export function loadChoresState(
  storage: Pick<Storage, 'getItem'> = window.localStorage,
  today = new Date(),
): ChoresState {
  const stored = storage.getItem(choresStorageKey)
  if (!stored) return createDefaultChoresState(today)
  try {
    const parsed = JSON.parse(stored) as ChoresState
    if (parsed.version !== 1 || !Array.isArray(parsed.people) || !Array.isArray(parsed.chores)) return createDefaultChoresState(today)
    return refreshRecurringChores(parsed, today)
  } catch {
    return createDefaultChoresState(today)
  }
}

export function saveChoresState(state: ChoresState, storage: Pick<Storage, 'setItem'> = window.localStorage) {
  storage.setItem(choresStorageKey, JSON.stringify(state))
}

export function upsertChore(state: ChoresState, chore: HouseholdChore): ChoresState {
  const exists = state.chores.some((item) => item.id === chore.id)
  return { ...state, chores: exists ? state.chores.map((item) => item.id === chore.id ? chore : item) : [...state.chores, chore] }
}

export function toggleChore(state: ChoresState, choreId: string): ChoresState {
  return { ...state, chores: state.chores.map((chore) => chore.id === choreId ? { ...chore, completed: !chore.completed } : chore) }
}

export function deleteChore(state: ChoresState, choreId: string): ChoresState {
  return { ...state, chores: state.chores.filter((chore) => chore.id !== choreId) }
}

export function getDueLabel(dateKey: string, today = new Date()) {
  const todayAtNoon = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12)
  const dueAtNoon = new Date(`${dateKey}T12:00:00`)
  const days = Math.round((dueAtNoon.getTime() - todayAtNoon.getTime()) / 86_400_000)
  if (days < 0) return `${Math.abs(days)}d overdue`
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(dueAtNoon)
}

export function refreshRecurringChores(state: ChoresState, today = new Date()): ChoresState {
  const todayKey = toDateKey(today)
  let changed = false
  const chores = state.chores.map((chore) => {
    if (chore.recurrence === 'Once' || chore.dueDate >= todayKey) return chore
    const nextDueDate = advanceRecurringDate(chore.dueDate, chore.recurrence, todayKey)
    if (nextDueDate === chore.dueDate && !chore.completed) return chore
    changed = true
    return { ...chore, dueDate: nextDueDate, completed: false }
  })
  return changed ? { ...state, chores } : state
}

export function toDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function advanceRecurringDate(dateKey: string, recurrence: Exclude<ChoreRecurrence, 'Once'>, todayKey: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey
  const year = Number(dateKey.slice(0, 4))
  const month = Number(dateKey.slice(5, 7))
  const day = Number(dateKey.slice(8, 10))
  let date = new Date(year, month - 1, day, 12)
  if (Number.isNaN(date.getTime())) return dateKey
  while (toDateKey(date) < todayKey) {
    if (recurrence === 'Daily') date = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 12)
    if (recurrence === 'Weekly') date = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 7, 12)
    if (recurrence === 'Monthly') date = addMonthClamped(date)
  }
  return toDateKey(date)
}

function addMonthClamped(date: Date) {
  const targetMonth = date.getMonth() + 1
  const lastDay = new Date(date.getFullYear(), targetMonth + 1, 0, 12).getDate()
  return new Date(date.getFullYear(), targetMonth, Math.min(date.getDate(), lastDay), 12)
}
