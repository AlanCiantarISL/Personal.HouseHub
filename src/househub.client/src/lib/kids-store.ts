export type MissionStatus = 'todo' | 'pending' | 'approved'
export type MissionIcon = 'tooth' | 'shirt' | 'toys' | 'heart' | 'book' | 'bed' | 'food'

export interface KidMission {
  id: string
  title: string
  stars: number
  status: MissionStatus
  icon: MissionIcon
  colour: string
}

export interface KidProfile {
  id: string
  name: string
  ageLabel: string
  avatarUrl: string | null
  colour: string
  softColour: string
  stars: number
  rewardName: string
  rewardCost: number
  missions: KidMission[]
}

export interface KidsQuestState {
  version: 1
  dayKey?: string
  selectedKidId: string
  kids: KidProfile[]
}

export const kidsStorageKey = 'househub.kids-quest.v1'

export function createDefaultKidsState(today = new Date()): KidsQuestState {
  return {
    version: 1,
    dayKey: toDateKey(today),
    selectedKidId: 'jamie',
    kids: [
      {
        id: 'jamie',
        name: 'Jamie',
        ageLabel: '4 years old',
        avatarUrl: '/demo/family/jamie.png',
        colour: '#6c5ce7',
        softColour: '#eeeaff',
        stars: 17,
        rewardName: 'Choose Saturday film',
        rewardCost: 25,
        missions: [
          { id: 'jamie-teeth', title: 'Brush my teeth', stars: 2, status: 'todo', icon: 'tooth', colour: '#4fa9dc' },
          { id: 'jamie-dressed', title: 'Get dressed', stars: 2, status: 'pending', icon: 'shirt', colour: '#ef7d66' },
          { id: 'jamie-toys', title: 'Put toys away', stars: 3, status: 'todo', icon: 'toys', colour: '#f0aa3c' },
          { id: 'jamie-kind', title: 'Be a kind helper', stars: 3, status: 'approved', icon: 'heart', colour: '#e35d89' },
          { id: 'jamie-book', title: 'Read a story', stars: 2, status: 'todo', icon: 'book', colour: '#5baa70' },
          { id: 'jamie-bed', title: 'Get ready for bed', stars: 2, status: 'todo', icon: 'bed', colour: '#7b78c8' },
        ],
      },
      {
        id: 'chloe',
        name: 'Chloe',
        ageLabel: 'Little helper',
        avatarUrl: '/demo/family/chloe.png',
        colour: '#e55d8f',
        softColour: '#ffeaf2',
        stars: 6,
        rewardName: 'Choose a bedtime story',
        rewardCost: 10,
        missions: [
          { id: 'chloe-toys', title: 'Toy in the basket', stars: 2, status: 'todo', icon: 'toys', colour: '#f0aa3c' },
          { id: 'chloe-book', title: 'Choose a story', stars: 1, status: 'todo', icon: 'book', colour: '#5baa70' },
          { id: 'chloe-kind', title: 'Gentle hands', stars: 2, status: 'approved', icon: 'heart', colour: '#e35d89' },
          { id: 'chloe-bed', title: 'Ready for bedtime', stars: 1, status: 'todo', icon: 'bed', colour: '#7b78c8' },
        ],
      },
    ],
  }
}

export function createEmptyKidsState(today = new Date()): KidsQuestState {
  const seeded = createDefaultKidsState(today)
  return {
    ...seeded,
    kids: seeded.kids.map((kid) => ({
      ...kid,
      stars: 0,
      missions: [],
    })),
  }
}

export function isMeaningfulLegacyKidsState(value: KidsQuestState): boolean {
  if (value?.version !== 1 || !Array.isArray(value.kids) || value.kids.length === 0) return false
  const defaults = createDefaultKidsState()
  if (value.kids.some((kid) => !defaults.kids.some((candidate) => candidate.id === kid.id))) return true
  return value.kids.some((kid) => {
    const original = defaults.kids.find((candidate) => candidate.id === kid.id)
    if (!original) return true
    return kid.stars !== original.stars
      || kid.rewardName !== original.rewardName
      || kid.rewardCost !== original.rewardCost
      || kid.missions.length !== original.missions.length
      || kid.missions.some((mission) => {
        const originalMission = original.missions.find((candidate) => candidate.id === mission.id)
        return !originalMission
          || mission.title !== originalMission.title
          || mission.stars !== originalMission.stars
          || mission.status !== originalMission.status
      })
  })
}

export function refreshKidsState(state: KidsQuestState, today = new Date()): KidsQuestState {
  const currentDayKey = toDateKey(today)
  if (!state.dayKey) return { ...state, dayKey: currentDayKey }
  if (state.dayKey === currentDayKey) return state
  return {
    ...state,
    dayKey: currentDayKey,
    kids: state.kids.map((kid) => ({
      ...kid,
      missions: kid.missions.map((mission) => ({ ...mission, status: 'todo' })),
    })),
  }
}

export function loadKidsState(
  storage: Pick<Storage, 'getItem'> = window.localStorage,
  today = new Date(),
): KidsQuestState {
  const stored = storage.getItem(kidsStorageKey)
  if (!stored) return createDefaultKidsState(today)
  try {
    const parsed = JSON.parse(stored) as KidsQuestState
    if (parsed.version !== 1 || !Array.isArray(parsed.kids) || parsed.kids.length === 0) return createDefaultKidsState(today)
    return refreshKidsState(parsed, today)
  } catch {
    return createDefaultKidsState(today)
  }
}

export function saveKidsState(state: KidsQuestState, storage: Pick<Storage, 'setItem'> = window.localStorage) {
  storage.setItem(kidsStorageKey, JSON.stringify(state))
}

export function updateMissionStatus(
  state: KidsQuestState,
  kidId: string,
  missionId: string,
  status: MissionStatus,
): KidsQuestState {
  return updateKid(state, kidId, (kid) => {
    const mission = kid.missions.find((item) => item.id === missionId)
    if (!mission || mission.status === status) return kid
    const shouldAward = status === 'approved' && mission.status === 'pending'
    return {
      ...kid,
      stars: shouldAward ? kid.stars + mission.stars : kid.stars,
      missions: kid.missions.map((item) => item.id === missionId ? { ...item, status } : item),
    }
  })
}

export function resetKidMissions(state: KidsQuestState, kidId: string): KidsQuestState {
  return updateKid(state, kidId, (kid) => ({
    ...kid,
    missions: kid.missions.map((mission) => ({ ...mission, status: 'todo' })),
  }))
}

export function addKidMission(
  state: KidsQuestState,
  kidId: string,
  input: Pick<KidMission, 'title' | 'stars' | 'icon' | 'colour'>,
): KidsQuestState {
  const mission: KidMission = {
    ...input,
    id: `mission-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    status: 'todo',
  }
  return updateKid(state, kidId, (kid) => ({ ...kid, missions: [...kid.missions, mission] }))
}

export function updateKidMission(
  state: KidsQuestState,
  kidId: string,
  missionId: string,
  updates: Pick<KidMission, 'title' | 'stars' | 'icon'>,
): KidsQuestState {
  return updateKid(state, kidId, (kid) => ({
    ...kid,
    missions: kid.missions.map((mission) => mission.id === missionId
      ? { ...mission, ...updates }
      : mission),
  }))
}

export function updateKidReward(
  state: KidsQuestState,
  kidId: string,
  rewardName: string,
  rewardCost: number,
): KidsQuestState {
  return updateKid(state, kidId, (kid) => ({ ...kid, rewardName: rewardName.trim(), rewardCost }))
}

export function redeemKidReward(state: KidsQuestState, kidId: string): KidsQuestState {
  return updateKid(state, kidId, (kid) => kid.stars < kid.rewardCost
    ? kid
    : { ...kid, stars: kid.stars - kid.rewardCost })
}

function updateKid(state: KidsQuestState, kidId: string, update: (kid: KidProfile) => KidProfile): KidsQuestState {
  return { ...state, kids: state.kids.map((kid) => kid.id === kidId ? update(kid) : kid) }
}

function toDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
