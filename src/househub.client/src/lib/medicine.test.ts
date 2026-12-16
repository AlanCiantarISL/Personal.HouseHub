import { describe, expect, it } from 'vitest'
import type { MedicineItem } from '../api/types'
import { filterMedicines, formatLargestDuration, getMedicineExpiryLabel, toNullableText } from './medicine'

const medicine = (overrides: Partial<MedicineItem>): MedicineItem => ({
  id: '1', name: 'Example', status: 'InStock', strengthOrForm: null, category: null,
  manufacturerExpiryDate: null, openedDate: null, discardAfterDate: null,
  prescribedFor: null, reason: null, prescriptionDate: null, dosage: null, doctorInstructions: null,
  storageLocation: null, barcode: null, photoUrl: null, prescriptionDocumentUrl: null, createdAtUtc: '', updatedAtUtc: '',
  effectiveExpiryDate: null, daysUntilExpiry: null, expiryState: 'None', ...overrides,
})

describe('filterMedicines', () => {
  const items = [
    medicine({ id: '1', name: 'Calpol', prescribedFor: 'Jamie', status: 'Low' }),
    medicine({ id: '2', name: 'Plasters', category: 'First aid', prescribedFor: null }),
    medicine({ id: '3', name: 'Cream', prescribedFor: 'Chloe', expiryState: 'Soon' }),
  ]

  it('searches useful medicine fields without case sensitivity', () => {
    expect(filterMedicines(items, 'FIRST', '', 'All').map((item) => item.id)).toEqual(['2'])
  })

  it('combines recipient and status filters', () => {
    expect(filterMedicines(items, '', 'Jamie', 'Low').map((item) => item.id)).toEqual(['1'])
  })

  it('groups Jamie and Chloe under the Kids filter', () => {
    expect(filterMedicines(items, '', 'Kids', 'All').map((item) => item.id)).toEqual(['1', '3'])
  })

  it('matches one person in a multi-person medicine', () => {
    const shared = medicine({ id: 'shared', prescribedFor: 'Jamie, Chloe' })
    expect(filterMedicines([shared], '', 'Chloe', 'All').map((item) => item.id)).toEqual(['shared'])
  })

  it('recognises a person inside a legacy free-text recipient and general medicines', () => {
    const legacy = medicine({ id: 'legacy', prescribedFor: 'Chloe baby throwing up' })
    const general = medicine({ id: 'general', prescribedFor: 'General household' })
    const noRecipient = medicine({ id: 'none', prescribedFor: null })
    expect(filterMedicines([legacy], '', 'Chloe', 'All').map((item) => item.id)).toEqual(['legacy'])
    expect(filterMedicines([general, noRecipient], '', 'Everyone', 'All').map((item) => item.id)).toEqual(['general', 'none'])
  })

  it('supports computed expiry filters', () => {
    expect(filterMedicines(items, '', '', 'ExpiringSoon').map((item) => item.id)).toEqual(['3'])
  })

  it('does not surface finished records in active expiry filters', () => {
    const finished = medicine({ id: 'finished', status: 'Finished', expiryState: 'Expired' })
    expect(filterMedicines([...items, finished], '', '', 'Expired')).toEqual([])
  })
})

describe('medicine labels', () => {
  it('turns relative expiry data into plain language', () => {
    expect(getMedicineExpiryLabel('Soon', 1)).toBe('Expires tomorrow')
    expect(getMedicineExpiryLabel('Expired', -3)).toBe('Expired 3 days ago')
    expect(getMedicineExpiryLabel('Okay', 365)).toBe('Expires in 1 year')
    expect(getMedicineExpiryLabel('Expired', -400)).toBe('Expired 1 year ago')
    expect(getMedicineExpiryLabel('None', null)).toBeNull()
  })

  it('uses the largest useful parent unit for longer durations', () => {
    expect(formatLargestDuration(730)).toBe('2 years')
    expect(formatLargestDuration(90)).toBe('3 months')
    expect(formatLargestDuration(21)).toBe('3 weeks')
    expect(formatLargestDuration(6)).toBe('6 days')
  })

  it('normalises optional text fields', () => {
    expect(toNullableText('  Fridge ')).toBe('Fridge')
    expect(toNullableText('   ')).toBeNull()
  })
})
