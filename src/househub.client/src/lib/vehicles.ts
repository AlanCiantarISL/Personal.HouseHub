export interface ServiceRecord {
  id: string
  what: string
  date: string
  place: string
  kilometres: number
  cost: number
  notes?: string
}

export interface VehicleReminder {
  id: string
  title: string
  dueDate: string
  intervalMonths: number | null
  notes: string
}

export interface VehicleProfile {
  name: string
  registration: string
  odometerKm: number | null
  notes: string
}

export interface VehicleState {
  version: 2
  profile: VehicleProfile
  history: ServiceRecord[]
  reminders: VehicleReminder[]
  profiles?: VehicleProfileEntry[]
  activeProfileId?: string
  vehicles?: VehicleRecord[]
}

export interface VehicleProfileEntry {
  id: string
  profile: VehicleProfile
}

export interface VehicleRecord {
  id: string
  profile: VehicleProfile
  history: ServiceRecord[]
  reminders: VehicleReminder[]
}

export const vehicleProfileAttachmentId = 'vehicle-profile'

export function vehicleAttachmentId(vehicleId: string) {
  return `vehicle-profile-${vehicleId}`
}

export function emptyVehicleState(): VehicleState {
  return {
    version: 2,
    profile: { name: 'Audi Q4 e-tron', registration: '', odometerKm: null, notes: '' },
    history: [],
    reminders: [],
    profiles: [{ id: 'vehicle-1', profile: { name: 'Audi Q4 e-tron', registration: '', odometerKm: null, notes: '' } }],
    activeProfileId: 'vehicle-1',
  }
}

export function isVehicleState(value: unknown): value is VehicleState {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value) && (value as VehicleState).version === 2)
}

export function normaliseVehicleState(value: unknown): VehicleState {
  if (Array.isArray(value)) return { ...emptyVehicleState(), history: value as ServiceRecord[] }
  if (!isVehicleState(value)) return emptyVehicleState()

  const defaults = emptyVehicleState()
  const legacyHistory = Array.isArray(value.history) ? value.history : []
  const legacyReminders = Array.isArray(value.reminders) ? value.reminders : []
  const vehicles = Array.isArray(value.vehicles) && value.vehicles.length > 0
    ? value.vehicles.filter((entry) => entry && typeof entry.id === 'string' && entry.profile).map((entry) => ({
      id: entry.id,
      profile: { ...defaults.profile, ...entry.profile },
      history: Array.isArray(entry.history) ? entry.history : [],
      reminders: Array.isArray(entry.reminders) ? entry.reminders : [],
    }))
    : (Array.isArray(value.profiles) && value.profiles.length > 0
      ? value.profiles.filter((entry) => entry && typeof entry.id === 'string' && entry.profile).map((entry, index) => ({
        id: entry.id,
        profile: { ...defaults.profile, ...entry.profile },
        history: index === 0 ? legacyHistory : [],
        reminders: index === 0 ? legacyReminders : [],
      }))
      : [{ id: 'vehicle-1', profile: { ...defaults.profile, ...value.profile }, history: legacyHistory, reminders: legacyReminders }])
  const activeProfileId = vehicles.some((entry) => entry.id === value.activeProfileId) ? value.activeProfileId : vehicles[0]?.id ?? 'vehicle-1'
  const activeVehicle = vehicles.find((entry) => entry.id === activeProfileId) ?? {
    id: 'vehicle-1',
    profile: defaults.profile,
    history: legacyHistory,
    reminders: legacyReminders,
  }
  return {
    version: 2,
    profile: activeVehicle.profile,
    history: activeVehicle.history,
    reminders: activeVehicle.reminders,
    profiles: vehicles.map(({ id, profile }) => ({ id, profile })),
    activeProfileId,
    vehicles,
  }
}

export function addVehicle(state: VehicleState, profile: VehicleProfile): VehicleState {
  const normalised = normaliseVehicleState(state)
  const id = `vehicle-${Date.now()}`
  const vehicles = [...(normalised.vehicles ?? []), { id, profile, history: [], reminders: [] }]
  return { ...normalised, profile, history: [], reminders: [], profiles: vehicles.map(({ id: vehicleId, profile: vehicleProfile }) => ({ id: vehicleId, profile: vehicleProfile })), activeProfileId: id, vehicles }
}

export function selectVehicle(state: VehicleState, id: string): VehicleState {
  const normalised = normaliseVehicleState(state)
  const selected = normalised.profiles?.find((entry) => entry.id === id)
  const vehicle = normalised.vehicles?.find((entry) => entry.id === id)
  return vehicle ? { ...normalised, activeProfileId: id, profile: vehicle.profile, history: vehicle.history, reminders: vehicle.reminders } : normalised
}

export function updateActiveVehicleProfile(state: VehicleState, profile: VehicleProfile): VehicleState {
  const normalised = normaliseVehicleState(state)
  const vehicles = (normalised.vehicles ?? []).map((entry) => entry.id === normalised.activeProfileId ? { ...entry, profile } : entry)
  const profiles = vehicles.map(({ id, profile: vehicleProfile }) => ({ id, profile: vehicleProfile }))
  return { ...normalised, profile, profiles, vehicles }
}

function updateActiveVehicle(state: VehicleState, changes: Partial<Pick<VehicleRecord, 'profile' | 'history' | 'reminders'>>): VehicleState {
  const normalised = normaliseVehicleState(state)
  const vehicles = (normalised.vehicles ?? []).map((entry) => entry.id === normalised.activeProfileId ? { ...entry, ...changes } : entry)
  const active = vehicles.find((entry) => entry.id === normalised.activeProfileId)
  return active ? { ...normalised, profile: active.profile, history: active.history, reminders: active.reminders, vehicles } : normalised
}

export function upsertServiceRecord(state: VehicleState, record: ServiceRecord): VehicleState {
  const normalised = normaliseVehicleState(state)
  const exists = normalised.history.some((item) => item.id === record.id)
  const history = exists
    ? normalised.history.map((item) => item.id === record.id ? record : item)
    : [record, ...normalised.history]
  const greatestRecordedOdometer = Math.max(
    normalised.profile.odometerKm ?? 0,
    ...history.map((item) => item.kilometres),
  )

  const profile = { ...normalised.profile, odometerKm: greatestRecordedOdometer > 0 ? greatestRecordedOdometer : normalised.profile.odometerKm }
  return updateActiveVehicle({ ...normalised, profile }, { profile, history })
}

export function removeServiceRecord(state: VehicleState, id: string): VehicleState {
  const normalised = normaliseVehicleState(state)
  return updateActiveVehicle(normalised, { history: normalised.history.filter((item) => item.id !== id) })
}

export function upsertVehicleReminder(state: VehicleState, reminder: VehicleReminder): VehicleState {
  const normalised = normaliseVehicleState(state)
  const exists = normalised.reminders.some((item) => item.id === reminder.id)
  return updateActiveVehicle(normalised, { reminders: exists
      ? normalised.reminders.map((item) => item.id === reminder.id ? reminder : item)
      : [...normalised.reminders, reminder] })
}

export function removeVehicleReminder(state: VehicleState, id: string): VehicleState {
  const normalised = normaliseVehicleState(state)
  return updateActiveVehicle(normalised, { reminders: normalised.reminders.filter((item) => item.id !== id) })
}

export function completeVehicleReminder(state: VehicleState, reminder: VehicleReminder): VehicleState {
  if (!reminder.intervalMonths) return removeVehicleReminder(state, reminder.id)
  return upsertVehicleReminder(state, {
    ...reminder,
    dueDate: addMonths(reminder.dueDate, reminder.intervalMonths),
  })
}

export function addMonths(dateKey: string, months: number) {
  const date = new Date(`${dateKey}T12:00:00`)
  const originalDay = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + months)
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(Math.min(originalDay, lastDay))
  return date.toISOString().slice(0, 10)
}
