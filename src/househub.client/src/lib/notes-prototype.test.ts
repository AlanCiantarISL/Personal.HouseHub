import { describe, expect, it } from 'vitest'
import { createNotesSeed, filterNotes, formatNoteAge, hasMeaningfulLegacyNotes, type HouseholdNote } from './notes-prototype'

const note = (overrides: Partial<HouseholdNote>): HouseholdNote => ({
  id: 'note',
  text: 'Remember the school bag',
  author: 'Yanica',
  pinned: false,
  tone: 'cream',
  createdAt: '2026-07-20T08:00:00Z',
  updatedAt: '2026-07-20T08:00:00Z',
  ...overrides,
})

describe('notes prototype helpers', () => {
  it('puts pinned notes first and combines filters', () => {
    const notes = [
      note({ id: '1', author: 'Alan', text: 'Plumber visit' }),
      note({ id: '2', author: 'Yanica', text: 'School trip', pinned: true }),
      note({ id: '3', author: 'Yanica', text: 'Birthday card' }),
    ]
    expect(filterNotes(notes, 'school', 'pinned', 'Yanica').map((item) => item.id)).toEqual(['2'])
  })

  it('uses conversational ages for recent notes', () => {
    const now = new Date('2026-07-22T13:00:00Z')
    expect(formatNoteAge('2026-07-22T08:00:00Z', now)).toBe('Today')
    expect(formatNoteAge('2026-07-21T08:00:00Z', now)).toBe('Yesterday')
  })

  it('ignores untouched sample notes while retaining a real edit', () => {
    const seed = createNotesSeed()
    expect(hasMeaningfulLegacyNotes(seed)).toBe(false)
    expect(hasMeaningfulLegacyNotes(seed.map((item, index) => index === 0
      ? { ...item, text: 'A real family message' }
      : item))).toBe(true)
  })
})
