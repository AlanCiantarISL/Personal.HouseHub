import { describe, expect, it } from 'vitest'
import { ChangedList, listChange } from './list-changes'

const task = { id: 'a', text: 'Pack bag', completed: false }
const list = { id: 'l', name: 'Weekend', tasks: [task] }
const edit = listChange({ kind: 'edit', listId: list.id, task, text: 'Pack picnic' })

describe('lists shared between the wall and a phone', () => {
  it('can rename without erasing someone else’s completion', () => {
    expect(edit([{ ...list, tasks: [{ ...task, completed: true }] }])[0]!.tasks)
      .toEqual([{ ...task, completed: true, text: 'Pack picnic' }])
  })
  it('refuses to resurrect edits or erase a newly added task', () => {
    expect(() => edit([{ ...list, tasks: [] }])).toThrow(ChangedList)
    expect(() => edit([{ ...list, tasks: [{ ...task, text: 'Find box' }] }])).toThrow(ChangedList)
    expect(() => listChange({ kind: 'name', id: 'l', previous: 'Weekend', name: 'Sunday' })([])).toThrow(ChangedList)
    expect(() => listChange({ kind: 'remove-list', list })([{ ...list, tasks: [task, { ...task, id: 'b' }] }])).toThrow(ChangedList)
  })
  it('can safely retry the same unconfirmed add', () => {
    const current = [list]
    expect(listChange({ kind: 'add', listId: 'l', task })(current)).toBe(current)
  })
})
