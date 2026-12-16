import { describe, expect, it } from 'vitest'
import { createExpenseSeed, hasMeaningfulLegacyExpenses } from './expenses-prototype'

describe('expense prototype migration helpers', () => {
  it('does not migrate the untouched ledger but preserves a household entry', () => {
    const seed = createExpenseSeed()
    expect(hasMeaningfulLegacyExpenses(seed)).toBe(false)
    expect(hasMeaningfulLegacyExpenses([
      {
        id: 'real-expense',
        description: 'School shoes',
        amount: 42,
        paidBy: 'Yanica',
        category: 'Kids',
        date: '2026-07-23',
      },
      ...seed,
    ])).toBe(true)
  })
})
