export type NoteTone = 'cream' | 'blue' | 'green' | 'yellow' | 'pink'

export interface HouseholdNote {
  id: string
  text: string
  author: string
  pinned: boolean
  tone: NoteTone
  createdAt: string
  updatedAt: string
}

export type NoteFilter = 'all' | 'pinned'

function isoDaysAgo(days: number) {
  const date = new Date()
  date.setDate(date.getDate() - days)
  return date.toISOString()
}

export function createNotesSeed(): HouseholdNote[] {
  return [
    { id: 'note-1', text: 'Pack Chloe’s changing bag before Saturday’s family lunch.', author: 'Yanica', pinned: true, tone: 'yellow', createdAt: isoDaysAgo(1), updatedAt: isoDaysAgo(1) },
    { id: 'note-2', text: 'Plumber coming Thursday at 2pm — someone needs to be home.', author: 'Alan', pinned: true, tone: 'blue', createdAt: isoDaysAgo(2), updatedAt: isoDaysAgo(2) },
    { id: 'note-3', text: 'Buy a birthday card for Grandpa before Wednesday.', author: 'Yanica', pinned: false, tone: 'pink', createdAt: isoDaysAgo(1), updatedAt: isoDaysAgo(1) },
    { id: 'note-4', text: 'Jamie is growing out of his school shoes.', author: 'Yanica', pinned: false, tone: 'green', createdAt: isoDaysAgo(4), updatedAt: isoDaysAgo(4) },
    { id: 'note-5', text: 'Audi service is pencilled in for February.', author: 'Alan', pinned: false, tone: 'cream', createdAt: isoDaysAgo(7), updatedAt: isoDaysAgo(7) },
  ]
}

export function hasMeaningfulLegacyNotes(notes: HouseholdNote[]) {
  const seed = createNotesSeed()
  if (notes.length === 0) return false
  if (notes.length !== seed.length) return true
  return notes.some((note, index) => {
    const example = seed[index]
    return !example
      || note.id !== example.id
      || note.text !== example.text
      || note.author !== example.author
      || note.pinned !== example.pinned
      || note.tone !== example.tone
  })
}

export function filterNotes(notes: HouseholdNote[], query: string, filter: NoteFilter, author: string) {
  const search = query.trim().toLocaleLowerCase()
  return notes
    .filter((note) => !search || `${note.text} ${note.author}`.toLocaleLowerCase().includes(search))
    .filter((note) => filter !== 'pinned' || note.pinned)
    .filter((note) => !author || note.author === author)
    .sort((left, right) => Number(right.pinned) - Number(left.pinned)
      || new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime())
}

export function formatNoteAge(isoDate: string, now = new Date()) {
  const date = new Date(isoDate)
  const days = Math.max(0, Math.floor((startOfDay(now).getTime() - startOfDay(date).getTime()) / 86_400_000))
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(date)
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}
