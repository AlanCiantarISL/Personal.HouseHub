import { describe, expect, it } from 'vitest'
import { getBinDay } from './bin-day'

// 2026-07-20 is a Monday, so this week runs Monday through Sunday in order.
const monday = new Date('2026-07-20T09:00:00')
const tuesday = new Date('2026-07-21T09:00:00')
const wednesday = new Date('2026-07-22T09:00:00')
const thursday = new Date('2026-07-23T09:00:00')
const friday = new Date('2026-07-24T09:00:00')
const saturday = new Date('2026-07-25T09:00:00')
const sunday = new Date('2026-07-26T09:00:00')

describe('getBinDay', () => {
  it('maps each collection day to its waste type', () => {
    expect(getBinDay(monday).today?.label).toBe('Organic')
    expect(getBinDay(tuesday).today?.label).toBe('Mixed')
    expect(getBinDay(wednesday).today?.label).toBe('Organic')
    expect(getBinDay(thursday).today?.label).toBe('Recycling')
    expect(getBinDay(friday).today?.label).toBe('Organic')
    expect(getBinDay(saturday).today?.label).toBe('Mixed')
  })

  it('pairs each waste type with the bag householders put out', () => {
    expect(getBinDay(monday).today?.bagLabel).toBe('White bag')
    expect(getBinDay(tuesday).today?.bagLabel).toBe('Black bag')
    expect(getBinDay(thursday).today?.bagLabel).toBe('Grey bag')
  })

  it('has no collection on Sunday', () => {
    expect(getBinDay(sunday).today).toBeNull()
  })

  it('points at Monday organic when Sunday has no collection', () => {
    const binDay = getBinDay(sunday)

    expect(binDay.next.label).toBe('Organic')
    expect(binDay.nextInDays).toBe(1)
    expect(binDay.nextDayLabel).toBe('Mon')
  })

  it('reports a collection day as its own next collection', () => {
    const binDay = getBinDay(thursday)

    expect(binDay.next.label).toBe('Recycling')
    expect(binDay.nextInDays).toBe(0)
  })
})
