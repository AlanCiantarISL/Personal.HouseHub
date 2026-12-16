export type IntegrationState = 'Connected' | 'NotConfigured' | 'Unavailable'

export interface DashboardSnapshot {
  date: string
  greeting: string
  familyMembers: FamilyMemberSummary[]
  today: CalendarSummary
  tomorrow: CalendarSummary
  weather: WeatherSummary
  vehicle: VehicleSummary
  kitchenCheck: KitchenCheckSummary
  needsAttention: AttentionItem[]
}

export interface VehicleSummary {
  state: IntegrationState
  message: string | null
  displayName: string
  batteryPercentage: number | null
  rangeKm: number | null
  chargingState: string | null
  isPluggedIn: boolean | null
  climateState: string | null
  lastUpdatedAt: string | null
  canStartClimate: boolean
  canStopClimate: boolean
}

export interface FamilyMemberSummary {
  id: string
  name: string
  colour: string
  avatarUrl: string | null
}

export interface CalendarSummary {
  state: IntegrationState
  isLiveData: boolean
  message: string | null
  events: CalendarEventSummary[]
  additionalEventCount: number
  lastSyncedAt: string | null
}

export interface CalendarDaySnapshot {
  date: string
  state: IntegrationState
  isLiveData: boolean
  message: string | null
  familyMembers: FamilyMemberSummary[]
  events: CalendarEventSummary[]
  lastSyncedAt: string | null
}

export interface CalendarRangeSnapshot {
  startDateInclusive: string
  endDateExclusive: string
  state: IntegrationState
  isLiveData: boolean
  message: string | null
  familyMembers: FamilyMemberSummary[]
  events: CalendarEventSummary[]
  lastSyncedAt: string | null
}

export interface CalendarEventSummary {
  id: string
  title: string
  familyMember: string
  colour: string
  startsAt: string
  endsAt: string | null
  isAllDay: boolean
  location: string | null
  description: string | null
}

export interface WeatherSummary {
  state: IntegrationState
  message: string | null
  isLiveData: boolean
  temperatureC: number | null
  condition: string | null
  highC: number | null
  lowC: number | null
  rainChancePercent: number | null
  location: string | null
  forecast: WeatherForecastDaySummary[]
}

export interface WeatherForecastDaySummary {
  date: string
  condition: string
  highC: number
  lowC: number
  rainChancePercent: number | null
}

export interface KitchenCheckSummary {
  state: IntegrationState
  message: string | null
  items: KitchenCheckItem[]
  lowItemCount: number
}

export interface KitchenCheckItem {
  id: string
  name: string
  quantity: number | null
  status: string
  imageUrl: string | null
}

export interface AttentionItem {
  id: string
  kind: string
  title: string
  detail: string
  severity: 'info' | 'warning' | 'urgent'
  destination: string | null
}

export interface SearchResult {
  id: string
  title: string
  subtitle: string
  kind: string
  destination: string
}

export interface HouseholdSettings {
  homeTitle: string
  locale: string
  timeZone: string
  parentSessionMinutes: number
  showChores: boolean
  updatedAtUtc: string
}

export interface GoogleCalendarStatus {
  credentialsConfigured: boolean
  connected: boolean
  accountLabel: string | null
  message: string | null
  lastSuccessfulSyncAtUtc: string | null
  calendars: GoogleCalendarSource[]
}

export interface GoogleCalendarSource {
  id: number
  displayName: string
  familyMemberName: string
  colour: string
  avatarUrl: string | null
  accessRole: string
  isPrimary: boolean
  enabled: boolean
}

export type MedicineStatus = 'InStock' | 'Low' | 'Finished'
export type MedicineExpiryState = 'None' | 'Okay' | 'Soon' | 'Expired'

export interface MedicineCatalogSnapshot {
  items: MedicineItem[]
  recipients: string[]
  inStockCount: number
  lowCount: number
  finishedCount: number
  expiringSoonCount: number
  expiredCount: number
  hiddenCount: number
}

export interface MedicineItem {
  id: string
  name: string
  status: MedicineStatus
  isHidden?: boolean
  strengthOrForm: string | null
  category: string | null
  manufacturerExpiryDate: string | null
  openedDate: string | null
  discardAfterDate: string | null
  prescribedFor: string | null
  reason: string | null
  prescriptionDate: string | null
  dosage: string | null
  doctorInstructions: string | null
  storageLocation: string | null
  barcode: string | null
  photoUrl: string | null
  prescriptionDocumentUrl: string | null
  createdAtUtc: string
  updatedAtUtc: string
  effectiveExpiryDate: string | null
  daysUntilExpiry: number | null
  expiryState: MedicineExpiryState
}

export interface MedicineUpsertRequest {
  name: string
  status: MedicineStatus
  strengthOrForm: string | null
  category: string | null
  manufacturerExpiryDate: string | null
  openedDate: string | null
  discardAfterDate: string | null
  prescribedFor: string | null
  reason: string | null
  prescriptionDate: string | null
  dosage: string | null
  doctorInstructions: string | null
  storageLocation: string | null
  barcode: string | null
}

export interface StatusBarSnapshot {
  appliance: ApplianceStatus
  weather: WeatherSummary
  homeBattery: BatteryStatus
  audiBattery: BatteryStatus
  solar: SolarStatus
  devices: DeviceBatteryGroup
}

export interface ApplianceStatus {
  state: IntegrationState
  message: string | null
  displayName: string
  isRunning: boolean
  isReady: boolean
  startedAt: string | null
}

export interface SolarStatus {
  state: IntegrationState
  message: string | null
  displayName: string
  watts: number | null
  lastUpdatedAt: string | null
}

export interface BatteryStatus {
  state: IntegrationState
  message: string | null
  displayName: string
  percentage: number | null
  isLow: boolean
  lastUpdatedAt: string | null
}

export interface DeviceBatteryGroup {
  state: IntegrationState
  message: string | null
  devices: DeviceBattery[]
  lowestPercentage: number | null
  lowCount: number
}

export interface DeviceBattery {
  id: string
  displayName: string
  kind: string
  percentage: number | null
  isLow: boolean
  lastUpdatedAt: string | null
}

export interface HomeAssistantQuickControlsSnapshot {
  state: IntegrationState
  message: string | null
  controls: HomeAssistantQuickControl[]
}

export interface HomeAssistantQuickControl {
  id: string
  displayName: string
  kind: 'Climate' | 'Vacuum'
  state: string
  isOn: boolean
  isAvailable: boolean
  currentTemperatureC: number | null
  targetTemperatureC: number | null
  batteryPercentage: number | null
  lastUpdatedAt: string | null
}
