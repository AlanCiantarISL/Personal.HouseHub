import { describe, expect, it } from 'vitest'
import { applySharedStateUpdate } from './shared-household-state'

interface ExampleState {
  items: string[]
}

const fallback: ExampleState = { items: [] }
describe('shared household state helpers', () => {
  it('applies direct values and functional updates', () => {
    expect(applySharedStateUpdate(fallback, { items: ['Milk'] })).toEqual({ items: ['Milk'] })
    expect(applySharedStateUpdate({ items: ['Milk'] }, (current) => ({
      items: [...current.items, 'Bread'],
    }))).toEqual({ items: ['Milk', 'Bread'] })
  })

})
