export type BinType = 'organic' | 'mixed' | 'recycle'

export interface BinCollection {
  type: BinType
  /** What is collected, e.g. "Organic". */
  label: string
  /** The bag householders put out, e.g. "White bag". */
  bagLabel: string
  /** Fill for the bag icon. */
  bagColour: string
  /** Outline for the bag icon, so a white bag stays visible on a light surface. */
  bagOutline: string
}

const organic: BinCollection = {
  type: 'organic',
  label: 'Organic',
  bagLabel: 'White bag',
  bagColour: '#f2f2ef',
  bagOutline: '#8b9099',
}

const mixed: BinCollection = {
  type: 'mixed',
  label: 'Mixed',
  bagLabel: 'Black bag',
  bagColour: '#2b2b2e',
  bagOutline: '#2b2b2e',
}

const recycle: BinCollection = {
  type: 'recycle',
  label: 'Recycling',
  bagLabel: 'Grey bag',
  bagColour: '#9aa0a6',
  bagOutline: '#6d737a',
}

/**
 * The household collection round, indexed by `Date.getDay()` so Sunday is first. This schedule is
 * fixed by the locality rather than configured, so it lives here as one table that is easy to
 * correct if the council ever changes the round.
 */
const weeklyCollections: readonly (BinCollection | null)[] = [
  null,     // Sunday
  organic,  // Monday
  mixed,    // Tuesday
  organic,  // Wednesday
  recycle,  // Thursday
  organic,  // Friday
  mixed,    // Saturday
]

export interface BinDay {
  /** Today's collection, or null on a day with no round. */
  today: BinCollection | null
  /** The next collection, used when today has none. Never null: the round runs six days a week. */
  next: BinCollection
  /** How far ahead `next` is, in days. 0 when it is today. */
  nextInDays: number
  /** Short weekday name for `next`, e.g. "Mon". */
  nextDayLabel: string
}

export function getBinDay(date: Date, locale = 'en-GB'): BinDay {
  const today = weeklyCollections[date.getDay()] ?? null
  if (today) {
    return {
      today,
      next: today,
      nextInDays: 0,
      nextDayLabel: date.toLocaleDateString(locale, { weekday: 'short' }),
    }
  }

  for (let offset = 1; offset <= 7; offset += 1) {
    const candidate = new Date(date)
    candidate.setDate(candidate.getDate() + offset)
    const collection = weeklyCollections[candidate.getDay()]
    if (collection) {
      return {
        today: null,
        next: collection,
        nextInDays: offset,
        nextDayLabel: candidate.toLocaleDateString(locale, { weekday: 'short' }),
      }
    }
  }

  // Unreachable while the round runs on at least one weekday, but keeps the return type honest.
  return { today: null, next: organic, nextInDays: 1, nextDayLabel: 'Mon' }
}
