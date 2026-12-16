import { describe, expect, it } from 'vitest'
import {
  advanceReminder,
  formatIntervalMonths,
  formatPetAge,
  getDueTiming,
  type PetReminder,
} from './pets'

describe('pet care helpers', () => {
  const today = new Date(2026, 6, 23, 10)

  it('uses natural due labels', () => {
    expect(getDueTiming('2026-07-23', today).label).toBe('Due today')
    expect(getDueTiming('2026-07-24', today).label).toBe('Due tomorrow')
    expect(getDueTiming('2026-08-23', today).label).toBe('In 4 weeks')
    expect(getDueTiming('2027-07-23', today).label).toBe('In 1 year')
    expect(getDueTiming(null, today)).toEqual({ days: null, label: 'Set schedule', tone: 'unscheduled' })
  })

  it('advances an overdue recurring treatment to its next future occurrence', () => {
    const reminder: PetReminder = {
      id: 'sandfly',
      petId: 'pet-1',
      title: 'Sandfly injection',
      intervalMonths: 3,
      nextDueDate: '2026-01-31',
      notes: '',
    }

    const completed = advanceReminder(reminder, today)

    expect(completed.lastCompletedDate).toBe('2026-07-23')
    expect(completed.nextDueDate).toBe('2026-07-30')
  })

  it('formats treatment cadence and age in household language', () => {
    expect(formatIntervalMonths(null)).toBe('Repeat not set')
    expect(formatIntervalMonths(1)).toBe('Every month')
    expect(formatIntervalMonths(12)).toBe('Every year')
    expect(formatPetAge('2024-07-23', today)).toBe('2 years old')
  })
})
