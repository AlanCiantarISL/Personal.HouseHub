import { describe, expect, it } from 'vitest'
import type { MedicineItem } from '../../api/types'
import { dateLine, displayDate, initialRecord, matchesForScan, recipientChoices, shelfItems } from './cabinet'

function pack(overrides: Partial<MedicineItem> = {}): MedicineItem {
  return {
    ...initialRecord(null), id: 'a', name: 'Sample', updatedAtUtc: '', createdAtUtc: '',
    photoUrl: null, prescriptionDocumentUrl: null, effectiveExpiryDate: null, daysUntilExpiry: null,
    expiryState: 'None', ...overrides,
  }
}

describe('Cabinet review', () => {
  const undated = pack()
  const expired = pack({ id: 'b', status: 'Low', manufacturerExpiryDate: '2027-01-03',
    discardAfterDate: '2026-02-14', effectiveExpiryDate: '2026-02-14', expiryState: 'Expired', daysUntilExpiry: -1 })
  const soon = pack({ id: 'c', effectiveExpiryDate: '2026-02-16', expiryState: 'Soon', daysUntilExpiry: 1 })
  const finished = pack({ id: 'd', status: 'Finished', effectiveExpiryDate: '2025-01-01', expiryState: 'Expired' })
  const hidden = pack({ ...expired, id: 'e', isHidden: true })
  const stock = pack({ id: 'f', status: 'Low' })
  const items = [undated, finished, soon, hidden, stock, expired]

  it('counts an overlapping date and stock issue only once, matching the dashboard', () => {
    expect(shelfItems(items, 'Review', '', '', 'priority')).toEqual([expired, soon, stock, finished])
    expect(shelfItems(items, 'Expired', '', '', 'priority')).toEqual([expired])
    expect(shelfItems(items, 'History', '', '', 'priority')).toEqual([hidden])
  })

  it('does not imply a missing date, or finished pack, is good to use', () => {
    expect(dateLine(undated)?.text).toBe('No expiry or discard date')
    expect(dateLine(finished)).toBeNull()
    expect(shelfItems(items, 'NoDate', '', '', 'priority')).toEqual([stock, undated])
    expect(shelfItems(items, 'All', '', '', 'latest').slice(0, 3)).toEqual([soon, expired, finished])
  })

  it('uses the server calendar day and distinguishes earlier discard dates from pack expiry', () => {
    expect(displayDate('2028-02-29')).toBe('29 Feb 2028')
    expect(dateLine(expired)).toMatchObject({ timing: 'Past discard date', text: 'Discard after 14 Feb 2026' })
    expect(dateLine(soon)).toMatchObject({ timing: 'Due tomorrow', text: 'Pack expiry 16 Feb 2026' })
    expect(dateLine({ ...soon, daysUntilExpiry: 0 })?.timing).toBe('Due today')
    expect(dateLine({ ...soon, daysUntilExpiry: 30 })?.timing).toBe('Due in 30 days')
  })

  it('retains the original record verbatim but never pre-fills instructions on a new pack', () => {
    const source = pack({ prescribedFor: 'Legacy free text', reason: 'Record only', doctorInstructions: 'Fixture', barcode: '0123456789012' })
    expect(initialRecord(source)).toMatchObject({ prescribedFor: 'Legacy free text', reason: 'Record only', doctorInstructions: 'Fixture' })
    expect(initialRecord(null, source.barcode!)).toMatchObject({ prescribedFor: null, reason: null, dosage: null, doctorInstructions: null, name: '' })
  })

  it('only offers simple recipient labels, never old notes or defaults', () => {
    expect(recipientChoices(['Everyone', 'Example', 'Example', 'Legacy free text'])).toEqual(['Everyone', 'Example'])
    expect(initialRecord(null).prescribedFor).toBeNull()
  })

  it('returns all matching packages, even from history, instead of guessing one strength', () => {
    const packages = [pack({ barcode: '123456789012' }), pack({ barcode: '0123456789012', isHidden: true })]
    expect(matchesForScan([...packages, pack()], '00123456789012')).toEqual(packages)
    expect(matchesForScan([pack()], '')).toEqual([])
  })
})
