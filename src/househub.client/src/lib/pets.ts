export type PetRecordKind = 'appointment' | 'vaccination' | 'treatment' | 'note'

export interface PetProfile {
  id: string
  name: string
  species: string
  breed: string
  birthDate: string
}

export interface PetRecord {
  id: string
  petId: string
  kind: PetRecordKind
  title: string
  date: string
  provider: string
  notes: string
}

export interface PetReminder {
  id: string
  petId: string
  title: string
  intervalMonths: number | null
  nextDueDate: string | null
  lastCompletedDate?: string
  notes: string
}

export interface PetHouseholdState {
  pets: PetProfile[]
  records: PetRecord[]
  reminders: PetReminder[]
}

export const emptyPetState: PetHouseholdState = {
  pets: [],
  records: [],
  reminders: [],
}

export type DueTone = 'overdue' | 'today' | 'soon' | 'later' | 'unscheduled'

export interface DueTiming {
  days: number | null
  label: string
  tone: DueTone
}

const dayMilliseconds = 24 * 60 * 60 * 1000

export function getDueTiming(dateValue: string | null | undefined, today = new Date()): DueTiming {
  if (!dateValue) {
    return {
      days: null,
      label: 'Set schedule',
      tone: 'unscheduled',
    }
  }

  const target = toLocalDate(dateValue)
  const base = startOfDay(today)
  const days = Math.round((target.getTime() - base.getTime()) / dayMilliseconds)

  if (days < 0) {
    const overdueDays = Math.abs(days)
    return {
      days,
      label: overdueDays === 1 ? '1 day overdue' : `${overdueDays} days overdue`,
      tone: 'overdue',
    }
  }

  if (days === 0) return { days, label: 'Due today', tone: 'today' }
  if (days === 1) return { days, label: 'Due tomorrow', tone: 'soon' }
  if (days < 14) return { days, label: `In ${days} days`, tone: 'soon' }
  if (days < 60) {
    const weeks = Math.round(days / 7)
    return { days, label: `In ${weeks} ${weeks === 1 ? 'week' : 'weeks'}`, tone: 'later' }
  }
  if (days < 365) {
    const months = Math.round(days / 30.44)
    return { days, label: `In ${months} ${months === 1 ? 'month' : 'months'}`, tone: 'later' }
  }

  const years = Math.round(days / 365.25)
  return { days, label: `In ${years} ${years === 1 ? 'year' : 'years'}`, tone: 'later' }
}

export function formatIntervalMonths(months: number | null | undefined) {
  if (!months) return 'Repeat not set'
  if (months === 1) return 'Every month'
  if (months === 12) return 'Every year'
  if (months > 12 && months % 12 === 0) {
    const years = months / 12
    return `Every ${years} years`
  }
  return `Every ${months} months`
}

export function formatPetAge(birthDate: string, today = new Date()) {
  if (!birthDate) return 'Age not added'

  const birth = toLocalDate(birthDate)
  if (birth > today) return 'Not born yet'

  let months = (today.getFullYear() - birth.getFullYear()) * 12 + today.getMonth() - birth.getMonth()
  if (today.getDate() < birth.getDate()) months -= 1

  if (months < 1) return 'Under 1 month'
  if (months < 24) return `${months} ${months === 1 ? 'month' : 'months'} old`

  const years = Math.floor(months / 12)
  return `${years} ${years === 1 ? 'year' : 'years'} old`
}

export function advanceReminder(reminder: PetReminder, completedOn = new Date()): PetReminder {
  if (!reminder.intervalMonths || !reminder.nextDueDate) return reminder
  const intervalMonths = Math.max(1, Math.round(reminder.intervalMonths))
  let nextDue = toLocalDate(reminder.nextDueDate)
  const completedDay = startOfDay(completedOn)

  do {
    nextDue = addMonthsClamped(nextDue, intervalMonths)
  } while (nextDue <= completedDay)

  return {
    ...reminder,
    intervalMonths,
    lastCompletedDate: toDateInputValue(completedDay),
    nextDueDate: toDateInputValue(nextDue),
  }
}

export function sortRemindersByDue(reminders: PetReminder[]) {
  return [...reminders].sort((left, right) => {
    if (!left.nextDueDate && !right.nextDueDate) return left.title.localeCompare(right.title)
    if (!left.nextDueDate) return 1
    if (!right.nextDueDate) return -1
    return left.nextDueDate.localeCompare(right.nextDueDate)
  })
}

export function sortRecordsNewestFirst(records: PetRecord[]) {
  return [...records].sort((left, right) => right.date.localeCompare(left.date))
}

export function formatRecordDate(dateValue: string) {
  return toLocalDate(dateValue).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function toDateInputValue(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function toLocalDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return startOfDay(new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1))
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function addMonthsClamped(date: Date, months: number) {
  const day = date.getDate()
  const result = new Date(date.getFullYear(), date.getMonth() + months, 1)
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate()
  result.setDate(Math.min(day, lastDay))
  return result
}
