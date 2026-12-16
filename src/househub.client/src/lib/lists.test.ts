import { describe, expect, it } from 'vitest'
import { createEmptyLists, removeListTask, saveList, saveListTask, setTaskCompleted } from './lists'

describe('shared family lists', () => {
  it('starts empty and supports separate named lists without duplicate names', () => {
    const empty = createEmptyLists()
    const home = saveList(empty, 'home', ' House ')
    const lists = saveList(home, 'holiday', 'Holiday')
    expect(empty).toEqual([])
    expect(lists.map((list) => list.name)).toEqual(['House', 'Holiday'])
    expect(saveList(lists, 'duplicate', 'HOUSE')).toBe(lists)
    expect(saveList(lists, 'holiday', ' House ')).toBe(lists)
    expect(saveList(lists, 'home', 'Home jobs')[0]!.name).toBe('Home jobs')
  })

  it('adds tasks to the selected list and can complete, reopen, edit and delete them', () => {
    const lists = saveList(saveList([], 'home', 'House'), 'holiday', 'Holiday')
    const added = saveListTask(lists, 'holiday', { id: 'task', text: ' Order   balloons ', completed: false })
    expect(added[0]!.tasks).toEqual([])
    expect(added[1]!.tasks[0]!.text).toBe('Order balloons')
    const done = setTaskCompleted(added, 'holiday', 'task', true)
    const edited = saveListTask(done, 'holiday', { id: 'task', text: 'Order blue balloons', completed: false })
    expect(edited[1]!.tasks[0]!).toMatchObject({ completed: true, text: 'Order blue balloons' })
    const reopened = setTaskCompleted(edited, 'holiday', 'task', false)
    expect(reopened[1]!.tasks[0]!.completed).toBe(false)
    expect(removeListTask(reopened, 'holiday', 'task')[1]!.tasks).toEqual([])
    expect(lists[1]!.tasks).toEqual([])
  })

  it('rebases additions without losing another device’s tasks and does not recreate a removed list', () => {
    const lists = saveList([], 'home', 'House')
    const first = saveListTask(lists, 'home', { id: 'a', text: 'First task', completed: false })
    const both = saveListTask(first, 'home', { id: 'b', text: 'Second task', completed: false })
    expect(both[0]!.tasks).toHaveLength(2)
    expect(saveListTask([], 'home', { id: 'a', text: 'First task', completed: false })).toEqual([])
    expect(saveListTask(lists, 'home', { id: 'a', text: '  ', completed: false })).toBe(lists)
  })
})
