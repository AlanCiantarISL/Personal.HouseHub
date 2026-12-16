export type UpkeepKind = 'routine' | 'service'
export type UpkeepStatus = 'overdue' | 'due' | 'soon' | 'ontrack'

export interface UpkeepTask {
  id: string
  name: string
  kind: UpkeepKind
  area: string
  intervalDays: number
  lastCompleted: string
  notes: string
}

export type UpkeepFilter = 'all' | UpkeepStatus

function isoDaysAgo(days: number) {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() - days)
  return date.toISOString()
}

export function createUpkeepSeed(): UpkeepTask[] {
  return [
    { id: 'upkeep-1', name: 'Mop floors', kind: 'routine', area: 'Whole house', intervalDays: 7, lastCompleted: isoDaysAgo(5), notes: '' },
    { id: 'upkeep-2', name: 'Change bedsheets', kind: 'routine', area: 'Bedrooms', intervalDays: 14, lastCompleted: isoDaysAgo(10), notes: '' },
    { id: 'upkeep-3', name: 'Clean bathroom', kind: 'routine', area: 'Bathroom', intervalDays: 7, lastCompleted: isoDaysAgo(8), notes: '' },
    { id: 'upkeep-4', name: 'Hoover downstairs', kind: 'routine', area: 'Downstairs', intervalDays: 4, lastCompleted: isoDaysAgo(2), notes: '' },
    { id: 'upkeep-5', name: 'Water the plants', kind: 'routine', area: 'Indoor plants', intervalDays: 3, lastCompleted: isoDaysAgo(3), notes: '' },
    { id: 'upkeep-6', name: 'Descale the kettle', kind: 'routine', area: 'Kitchen', intervalDays: 30, lastCompleted: isoDaysAgo(24), notes: '' },
    { id: 'upkeep-7', name: 'Clean the fridge', kind: 'routine', area: 'Kitchen', intervalDays: 21, lastCompleted: isoDaysAgo(26), notes: '' },
    { id: 'upkeep-8', name: 'RO filter · F2', kind: 'service', area: 'Water system', intervalDays: 182, lastCompleted: isoDaysAgo(178), notes: 'Replacement filter kept in utility cupboard.' },
    { id: 'upkeep-9', name: 'RO sediment filter', kind: 'service', area: 'Water system', intervalDays: 365, lastCompleted: isoDaysAgo(242), notes: '' },
    { id: 'upkeep-10', name: 'Water softener salt', kind: 'service', area: 'Utility room', intervalDays: 60, lastCompleted: isoDaysAgo(39), notes: 'Check salt level before ordering.' },
    { id: 'upkeep-11', name: 'Boiler service', kind: 'service', area: 'Heating', intervalDays: 365, lastCompleted: isoDaysAgo(278), notes: 'Annual service with usual engineer.' },
    { id: 'upkeep-12', name: 'Smoke alarm test', kind: 'service', area: 'Safety', intervalDays: 30, lastCompleted: isoDaysAgo(35), notes: 'Test upstairs and downstairs together.' },
  ]
}

const upkeepSeedOffsets = new Map<string, number>([
  ['upkeep-1', 5],
  ['upkeep-2', 10],
  ['upkeep-3', 8],
  ['upkeep-4', 2],
  ['upkeep-5', 3],
  ['upkeep-6', 24],
  ['upkeep-7', 26],
  ['upkeep-8', 178],
  ['upkeep-9', 242],
  ['upkeep-10', 39],
  ['upkeep-11', 278],
  ['upkeep-12', 35],
])

export function hasMeaningfulLegacyUpkeep(tasks: UpkeepTask[]) {
  const seed = createUpkeepSeed()
  if (tasks.length === 0) return false
  if (tasks.length !== seed.length) return true
  const seedById = new Map(seed.map((task) => [task.id, task]))
  const inferredSeedDays = new Set<string>()

  for (const task of tasks) {
    const example = seedById.get(task.id)
    const offset = upkeepSeedOffsets.get(task.id)
    if (!example || offset === undefined) return true
    if (task.name !== example.name
      || task.kind !== example.kind
      || task.area !== example.area
      || task.intervalDays !== example.intervalDays
      || task.notes !== example.notes) return true

    const completed = new Date(task.lastCompleted)
    if (Number.isNaN(completed.getTime())) return true
    completed.setDate(completed.getDate() + offset)
    inferredSeedDays.add(completed.toISOString().slice(0, 10))
  }

  return inferredSeedDays.size !== 1
}

export function getUpkeepTiming(task: UpkeepTask, now = new Date()) {
  const today = dayNumber(now)
  const completed = dayNumber(new Date(task.lastCompleted))
  const daysAgo = Math.max(0, today - completed)
  const daysUntilDue = task.intervalDays - daysAgo
  const status: UpkeepStatus = daysUntilDue < 0
    ? 'overdue'
    : daysUntilDue === 0
      ? 'due'
      : daysUntilDue <= Math.max(3, Math.ceil(task.intervalDays * 0.1))
        ? 'soon'
        : 'ontrack'
  return { daysAgo, daysUntilDue, status }
}

export function formatLastDone(daysAgo: number) {
  if (daysAgo === 0) return 'Today'
  if (daysAgo === 1) return 'Yesterday'
  return `${daysAgo} days ago`
}

export function formatDue(daysUntilDue: number) {
  if (daysUntilDue < 0) return `Overdue by ${Math.abs(daysUntilDue)}d`
  if (daysUntilDue === 0) return 'Due today'
  if (daysUntilDue === 1) return 'Due tomorrow'
  return `Due in ${daysUntilDue}d`
}

export function filterUpkeepTasks(tasks: UpkeepTask[], query: string, filter: UpkeepFilter, kind?: UpkeepKind) {
  const search = query.trim().toLocaleLowerCase()
  return tasks
    .filter((task) => !kind || task.kind === kind)
    .filter((task) => !search || `${task.name} ${task.area} ${task.notes}`.toLocaleLowerCase().includes(search))
    .filter((task) => filter === 'all' || getUpkeepTiming(task).status === filter)
    .sort((left, right) => getUpkeepTiming(left).daysUntilDue - getUpkeepTiming(right).daysUntilDue)
}

function dayNumber(date: Date) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000)
}
