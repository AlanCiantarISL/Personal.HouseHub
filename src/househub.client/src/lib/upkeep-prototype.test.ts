import { describe, expect, it } from 'vitest'
import { createUpkeepSeed, filterUpkeepTasks, formatDue, getUpkeepTiming, hasMeaningfulLegacyUpkeep, type UpkeepTask } from './upkeep-prototype'

const task = (overrides: Partial<UpkeepTask>): UpkeepTask => ({
  id: 'task',
  name: 'Clean fridge',
  kind: 'routine',
  area: 'Kitchen',
  intervalDays: 7,
  lastCompleted: '2026-07-12T12:00:00Z',
  notes: '',
  ...overrides,
})

describe('upkeep prototype helpers', () => {
  it('identifies overdue, due and on-track schedules', () => {
    const now = new Date('2026-07-22T12:00:00Z')
    expect(getUpkeepTiming(task({ intervalDays: 7 }), now).status).toBe('overdue')
    expect(getUpkeepTiming(task({ intervalDays: 10 }), now).status).toBe('due')
    expect(getUpkeepTiming(task({ intervalDays: 30 }), now).status).toBe('ontrack')
    expect(formatDue(-3)).toBe('Overdue by 3d')
  })

  it('filters by kind and text', () => {
    const tasks = [
      task({ id: '1' }),
      task({ id: '2', name: 'Boiler service', kind: 'service', area: 'Heating' }),
    ]
    expect(filterUpkeepTasks(tasks, 'boiler', 'all', 'service').map((item) => item.id)).toEqual(['2'])
  })

  it('distinguishes an untouched sample schedule from a completed household task', () => {
    const seed = createUpkeepSeed()
    expect(hasMeaningfulLegacyUpkeep(seed)).toBe(false)
    expect(hasMeaningfulLegacyUpkeep(seed.map((item, index) => index === 0
      ? { ...item, lastCompleted: new Date().toISOString() }
      : item))).toBe(true)
  })
})
