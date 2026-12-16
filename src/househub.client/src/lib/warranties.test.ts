import { describe, expect, it } from 'vitest'
import {
  calculateWarrantyExpiry,
  getWarrantyCoverageState,
  mergeWarrantyRecords,
  type WarrantyRecord,
} from './warranties'

describe('warranty helpers', () => {
  it('calculates a calendar-year warranty expiry', () => {
    expect(calculateWarrantyExpiry('2025-11-28', 5)).toBe('2030-11-28')
    expect(calculateWarrantyExpiry('2020-12-01', 2)).toBe('2022-12-01')
  })

  it('uses a natural largest unit for remaining cover', () => {
    const today = new Date(2026, 6, 25, 10)
    expect(getWarrantyCoverageState('2027-07-25', today).detail).toBe('Covered for 1 year')
    expect(getWarrantyCoverageState('2026-08-08', today).detail).toBe('Expires in 2 weeks')
  })

  it('merges records by canonical item name without overwriting existing details', () => {
    const existing: WarrantyRecord = {
      id: 'existing',
      name: 'Bosch Dishwasher',
      place: 'Kitchen',
      retailer: 'Existing retailer',
      purchased: '2020-01-01',
      expires: '2030-01-01',
      length: '10 years',
      documents: [],
    }
    const proposed: WarrantyRecord = {
      ...existing,
      id: 'proposed',
      name: '  BOSCH dishwasher ',
      retailer: 'Proposed retailer',
    }

    expect(mergeWarrantyRecords([existing], [proposed])).toEqual([existing])
  })
})
