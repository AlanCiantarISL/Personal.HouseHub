import { describe, expect, it } from 'vitest'
import { formatWatts } from './power'

describe('formatWatts', () => {
  it('keeps readings under a kilowatt in whole watts', () => {
    expect(formatWatts(0)).toBe('0 W')
    expect(formatWatts(940.4)).toBe('940 W')
    expect(formatWatts(999)).toBe('999 W')
  })

  it('switches to kilowatts at a thousand watts', () => {
    expect(formatWatts(1000)).toBe('1 kW')
    expect(formatWatts(2432)).toBe('2.4 kW')
  })

  it('drops the decimal once the reading reaches ten kilowatts', () => {
    expect(formatWatts(10_400)).toBe('10 kW')
    expect(formatWatts(12_600)).toBe('13 kW')
  })

  it('handles a negative reading without losing the unit', () => {
    expect(formatWatts(-250)).toBe('-250 W')
    expect(formatWatts(-2400)).toBe('-2.4 kW')
  })
})
