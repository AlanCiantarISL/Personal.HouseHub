import { describe, expect, it } from 'vitest'
import {
  completeVehicleReminder,
  emptyVehicleState,
  normaliseVehicleState,
  upsertServiceRecord,
  upsertVehicleReminder,
  type ServiceRecord,
  type VehicleReminder,
} from './vehicles'

describe('vehicle record helpers', () => {
  it('preserves the Audi placeholder while normalising missing data', () => {
    expect(normaliseVehicleState(null)).toEqual(emptyVehicleState())
    expect(normaliseVehicleState([]).profile.name).toBe('Audi Q4 e-tron')
  })

  it('adds and edits a service record without duplicating it', () => {
    const service: ServiceRecord = {
      id: 'service-1',
      what: 'Scheduled service',
      date: '2026-07-20',
      place: 'Audi',
      kilometres: 18_500,
      cost: 240,
      notes: '',
    }
    const added = upsertServiceRecord(emptyVehicleState(), service)
    const edited = upsertServiceRecord(added, { ...service, cost: 260, kilometres: 18_700 })

    expect(edited.history).toHaveLength(1)
    expect(edited.history[0]?.cost).toBe(260)
    expect(edited.profile.odometerKm).toBe(18_700)
  })

  it('advances recurring reminders and removes completed one-off reminders', () => {
    const annual: VehicleReminder = {
      id: 'insurance',
      title: 'Insurance',
      dueDate: '2026-01-31',
      intervalMonths: 12,
      notes: '',
    }
    const oneOff: VehicleReminder = {
      id: 'tyres',
      title: 'Replace tyres',
      dueDate: '2026-03-01',
      intervalMonths: null,
      notes: '',
    }
    const state = upsertVehicleReminder(upsertVehicleReminder(emptyVehicleState(), annual), oneOff)
    const advanced = completeVehicleReminder(state, annual)
    const completed = completeVehicleReminder(advanced, oneOff)

    expect(advanced.reminders.find((item) => item.id === annual.id)?.dueDate).toBe('2027-01-31')
    expect(completed.reminders).toHaveLength(1)
    expect(completed.reminders[0]?.id).toBe(annual.id)
  })
})
