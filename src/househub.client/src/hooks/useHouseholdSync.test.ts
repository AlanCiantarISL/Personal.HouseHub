import { describe, expect, it } from 'vitest'
import { changedQueries } from './useHouseholdSync'

describe('Household change hints', () => {
  const prior = { epoch: 'one', changes: { inventory: 7, medicines: 3 } }

  it('does not re-download unchanged lists or the cabinet', () => {
    expect(changedQueries(prior, prior)).toEqual([])
    expect(changedQueries(prior, { epoch: 'one', changes: { inventory: 8, medicines: 3 } }))
      .toEqual([['household-data', 'inventory'], ['global-search']])
  })

  it('refreshes only the relevant cache keys on medicine changes', () => {
    expect(changedQueries(prior, { epoch: 'one', changes: { inventory: 7, medicines: 4 } }))
      .toEqual([['medicines'], ['cabinet-overview'], ['dashboard']])
  })

  it('re-reads household content even if the restarted server has no change hints', () => {
    expect(changedQueries(prior, { epoch: 'two', changes: {} }))
      .toEqual(expect.arrayContaining([['household-data'], ['medicines'], ['dashboard']]))
  })
})
