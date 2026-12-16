import { describe, expect, it } from 'vitest'
import { createDefaultChoresState, deleteChore, getDueLabel, refreshRecurringChores, toggleChore, upsertChore } from './chores-store'

describe('chores state', () => {
  it('toggles a single chore without changing its other details', () => {
    const state = createDefaultChoresState(new Date(2026, 6, 22))
    const next = toggleChore(state, 'chore-plants')
    expect(next.chores.find((chore) => chore.id === 'chore-plants')?.completed).toBe(true)
    expect(next.chores.find((chore) => chore.id === 'chore-plants')?.title).toBe('Water the plants')
  })

  it('adds, updates and deletes practical chores', () => {
    const state = createDefaultChoresState(new Date(2026, 6, 22))
    const chore = { id: 'new', title: 'Test alarms', assigneeId: 'alan', dueDate: '2026-07-23', recurrence: 'Monthly' as const, completed: false, note: '' }
    const added = upsertChore(state, chore)
    expect(added.chores.at(-1)).toEqual(chore)
    expect(deleteChore(added, 'new').chores.some((item) => item.id === 'new')).toBe(false)
  })

  it('turns dates into glanceable due labels', () => {
    const today = new Date(2026, 6, 22)
    expect(getDueLabel('2026-07-21', today)).toBe('1d overdue')
    expect(getDueLabel('2026-07-22', today)).toBe('Today')
    expect(getDueLabel('2026-07-23', today)).toBe('Tomorrow')
  })

  it('rolls recurring chores forward while leaving one-off chores overdue', () => {
    const state = createDefaultChoresState(new Date(2026, 6, 20))
    state.chores = [
      { id: 'daily', title: 'Daily', assigneeId: 'alan', dueDate: '2026-07-20', recurrence: 'Daily', completed: true, note: '' },
      { id: 'weekly', title: 'Weekly', assigneeId: 'alan', dueDate: '2026-07-15', recurrence: 'Weekly', completed: true, note: '' },
      { id: 'once', title: 'Once', assigneeId: 'alan', dueDate: '2026-07-20', recurrence: 'Once', completed: false, note: '' },
    ]

    const refreshed = refreshRecurringChores(state, new Date(2026, 6, 22))

    expect(refreshed.chores.find((chore) => chore.id === 'daily')).toMatchObject({ dueDate: '2026-07-22', completed: false })
    expect(refreshed.chores.find((chore) => chore.id === 'weekly')).toMatchObject({ dueDate: '2026-07-22', completed: false })
    expect(refreshed.chores.find((chore) => chore.id === 'once')?.dueDate).toBe('2026-07-20')
  })
})
