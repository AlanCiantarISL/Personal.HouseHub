import { describe, expect, it } from 'vitest'
import {
  mergeRequestedBaileyCare,
  mergeRequestedMachineWarranties,
} from './requested-household-import'
import { emptyPetState } from './pets'

describe('requested household import', () => {
  it('adds the five supplied machines once and preserves records already present', () => {
    const first = mergeRequestedMachineWarranties([])
    const second = mergeRequestedMachineWarranties(first)

    expect(first).toHaveLength(5)
    expect(second).toEqual(first)
    expect(first.find((record) => record.name === 'Bosch Washing Machine')).toMatchObject({
      retailer: 'Oxford House',
      purchased: '2025-11-28',
      expires: '2030-11-28',
      length: '5 years',
    })
  })

  it('adds Bailey and unscheduled care reminders without inventing veterinary timing', () => {
    const first = mergeRequestedBaileyCare(emptyPetState)
    const second = mergeRequestedBaileyCare(first)

    expect(first.pets).toEqual([
      expect.objectContaining({ id: 'imported-pet-bailey', name: 'Bailey', species: 'Dog' }),
    ])
    expect(first.reminders).toHaveLength(5)
    expect(first.reminders.every((reminder) => reminder.nextDueDate === null)).toBe(true)
    expect(first.reminders.find((reminder) => reminder.title === 'Yearly booster vaccine')?.intervalMonths).toBe(12)
    expect(first.reminders.find((reminder) => reminder.title === 'Flea treatment')?.intervalMonths).toBeNull()
    expect(second).toEqual(first)
  })

  it('uses an existing Bailey profile without overwriting it', () => {
    const existing = {
      pets: [{ id: 'bailey-real', name: 'BAILEY', species: 'Dog', breed: 'Maltese', birthDate: '2021-04-10' }],
      records: [],
      reminders: [],
    }

    const merged = mergeRequestedBaileyCare(existing)

    expect(merged.pets).toEqual(existing.pets)
    expect(merged.reminders.every((reminder) => reminder.petId === 'bailey-real')).toBe(true)
  })
})
