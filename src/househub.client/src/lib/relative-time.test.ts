import { describe, expect, it } from 'vitest'
import { formatTimeAgo } from './relative-time'

const now = new Date('2026-07-22T21:00:00')
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString()

describe('formatTimeAgo', () => {
  it('returns null when there is no timestamp', () => {
    expect(formatTimeAgo(null, now)).toBeNull()
    expect(formatTimeAgo('not a date', now)).toBeNull()
  })

  it('describes the last hour in minutes', () => {
    expect(formatTimeAgo(minutesAgo(0), now)).toBe('Just now')
    expect(formatTimeAgo(minutesAgo(12), now)).toBe('12m ago')
    expect(formatTimeAgo(minutesAgo(59), now)).toBe('59m ago')
  })

  it('switches to hours after an hour', () => {
    expect(formatTimeAgo(minutesAgo(60), now)).toBe('1h ago')
    expect(formatTimeAgo(minutesAgo(6 * 60 + 1), now)).toBe('6h ago')
  })

  it('names yesterday rather than counting hours', () => {
    expect(formatTimeAgo(minutesAgo(25 * 60), now)).toBe('Yesterday')
  })

  it('counts days up to a week', () => {
    expect(formatTimeAgo(minutesAgo(3 * 24 * 60), now)).toBe('3d ago')
  })

  it('falls back to a date beyond a week', () => {
    expect(formatTimeAgo(minutesAgo(10 * 24 * 60), now)).toBe('12 Jul')
  })

  it('treats a clock skewed into the future as just now', () => {
    expect(formatTimeAgo(minutesAgo(-5), now)).toBe('Just now')
  })
})
