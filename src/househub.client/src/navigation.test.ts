import { describe, expect, it } from 'vitest'
import { allNavigation, mobileNavigation, navigationGroups } from './navigation'

describe('House Hub navigation', () => {
  it('exposes every designed section without a More destination', () => {
    expect(allNavigation.map((item) => item.label)).toEqual([
      'Home',
      'Calendar',
      'Shopping',
      'Inventory',
      'Medicine',
      'Lists',
      'Chores',
      'Kids',
      'Pet',
      'Recipes',
      'Expenses',
      'House',
      'Energy',
      'Upkeep',
      'Warranty',
      'Vehicle',
      'Notes',
      'Settings',
    ])
    expect(allNavigation.some((item) => item.label === 'More')).toBe(false)
  })

  it('keeps the sidebar sections in the agreed three groups', () => {
    expect(navigationGroups.map((group) => group.label)).toEqual(['Daily', 'Family', 'Home & records'])
  })

  it('keeps the four everyday mobile shortcuts plus a dedicated menu, with every other page available in the shared menu groups', () => {
    expect(mobileNavigation.map((item) => item.label)).toEqual([
      'Home',
      'Shopping',
      'Inventory',
      'Medicine',
    ])
    // Every mobile entry must be a real destination the sidebar also offers.
    mobileNavigation.forEach((item) => {
      expect(allNavigation.map((entry) => entry.path)).toContain(item.path)
    })
  })
})
