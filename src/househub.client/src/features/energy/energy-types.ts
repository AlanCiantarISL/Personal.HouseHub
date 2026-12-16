export type EnergyIntegrationState = 'Connected' | 'NotConfigured' | 'Unavailable'

export interface EnergyLiveSnapshot {
  state: EnergyIntegrationState
  message: string | null
  gridPowerW: number | null
  homeLoadPowerW: number | null
  solarPowerW: number | null
  batteryPowerW: number | null
  batteryStateOfChargePercent: number | null
  solarEnergyTodayKwh: number | null
  gridImportTodayKwh: number | null
  feedInTodayKwh: number | null
  selfUsedTodayKwh: number | null
  lastUpdatedAt: string | null
}
