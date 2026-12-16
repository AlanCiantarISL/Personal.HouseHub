import { describe, expect, it } from 'vitest'
import { getInitials } from './format'

describe('getInitials', () => {
  it('returns up to two initials', () => {
    expect(getInitials('Jamie Lee')).toBe('JL')
  })
})

