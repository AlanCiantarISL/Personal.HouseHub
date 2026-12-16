export interface Expense {
  id: string
  description: string
  amount: number
  paidBy: string
  category: string
  date: string
  currencyCode?: string
}

const initialExpenses: Expense[] = [
  { id: '1', description: 'Weekly supermarket shop', amount: 86.42, paidBy: 'Yanica', category: 'Groceries', date: '2026-07-20' },
  { id: '2', description: 'Summer school swimming kit', amount: 31.90, paidBy: 'Alan', category: 'Kids', date: '2026-07-18' },
  { id: '3', description: 'Family lunch', amount: 54.00, paidBy: 'Alan', category: 'Eating out', date: '2026-07-14' },
  { id: '4', description: 'Pharmacy', amount: 18.75, paidBy: 'Yanica', category: 'Health', date: '2026-07-10' },
  { id: '5', description: 'Electricity top-up', amount: 72.15, paidBy: 'Alan', category: 'Home', date: '2026-07-06' },
]

export function createExpenseSeed(): Expense[] {
  return initialExpenses.map((expense) => ({ ...expense }))
}

export function hasMeaningfulLegacyExpenses(expenses: Expense[]) {
  return JSON.stringify(expenses) !== JSON.stringify(initialExpenses)
}
