import { describe, expect, it } from 'vitest'
import { createDefaultKidsState, kidsStorageKey, loadKidsState, redeemKidReward, resetKidMissions, updateMissionStatus } from './kids-store'

describe('kids quest state', () => {
  it('awards stars only when a waiting mission is approved', () => {
    const initial = createDefaultKidsState()
    const jamie = initial.kids.find((kid) => kid.id === 'jamie')!
    const approved = updateMissionStatus(initial, 'jamie', 'jamie-dressed', 'approved')
    expect(approved.kids.find((kid) => kid.id === 'jamie')!.stars).toBe(jamie.stars + 2)
    expect(updateMissionStatus(approved, 'jamie', 'jamie-dressed', 'approved')).toEqual(approved)
  })

  it('keeps earned stars when daily missions reset', () => {
    const initial = createDefaultKidsState()
    const reset = resetKidMissions(initial, 'jamie')
    expect(reset.kids[0]?.missions.every((mission) => mission.status === 'todo')).toBe(true)
    expect(reset.kids[0]?.stars).toBe(initial.kids[0]?.stars)
  })

  it('redeems a reward only when enough stars are available', () => {
    const initial = createDefaultKidsState()
    expect(redeemKidReward(initial, 'jamie').kids[0]?.stars).toBe(17)
    const enough = { ...initial, kids: initial.kids.map((kid) => kid.id === 'jamie' ? { ...kid, stars: 30 } : kid) }
    expect(redeemKidReward(enough, 'jamie').kids[0]?.stars).toBe(5)
  })

  it('starts a new mission day without removing earned stars or custom missions', () => {
    const yesterday = createDefaultKidsState(new Date(2026, 6, 21))
    const storage = { getItem: (key: string) => key === kidsStorageKey ? JSON.stringify(yesterday) : null }

    const today = loadKidsState(storage, new Date(2026, 6, 22))

    expect(today.dayKey).toBe('2026-07-22')
    expect(today.kids[0]?.stars).toBe(yesterday.kids[0]?.stars)
    expect(today.kids[0]?.missions.map((mission) => mission.id)).toEqual(yesterday.kids[0]?.missions.map((mission) => mission.id))
    expect(today.kids.flatMap((kid) => kid.missions).every((mission) => mission.status === 'todo')).toBe(true)
  })
})
