import { ApiError, apiRequest } from '../api/client'

export const householdDataKeys = [
  'inventory',
  'chores',
  'kids',
  'recipes',
  'meal-plan',
  'expenses',
  'upkeep',
  'warranties',
  'vehicle-history',
  'notes',
  'lists',
  'pets',
  'shops',
] as const

export type HouseholdDataKey = (typeof householdDataKeys)[number]
export type SharedStateUpdate<T> = T | ((current: T) => T)

export interface HouseholdDataEnvelope<T> {
  key: HouseholdDataKey
  data: T
  revision: number
  updatedAt: string
}

export interface HouseholdDataTransport {
  get<T>(key: HouseholdDataKey): Promise<HouseholdDataEnvelope<T> | null>
  put<T>(
    key: HouseholdDataKey,
    data: T,
    expectedRevision: number | null,
  ): Promise<HouseholdDataEnvelope<T>>
}

export class HouseholdDataConflictError extends Error {
  constructor(message = 'This household data changed on another device.') {
    super(message)
    this.name = 'HouseholdDataConflictError'
  }
}

export const householdDataTransport: HouseholdDataTransport = {
  async get<T>(key: HouseholdDataKey) {
    try {
      return await apiRequest<HouseholdDataEnvelope<T>>(`/api/household-data/${encodeURIComponent(key)}`, {
        cache: 'no-store', signal: AbortSignal.timeout(15_000),
      })
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null
      throw error
    }
  },

  async put<T>(key: HouseholdDataKey, data: T, expectedRevision: number | null) {
    try {
      return await apiRequest<HouseholdDataEnvelope<T>>(`/api/household-data/${encodeURIComponent(key)}`, {
        method: 'PUT', signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({ data, expectedRevision }),
      })
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        throw new HouseholdDataConflictError()
      }
      throw error
    }
  },
}

export function applySharedStateUpdate<T>(current: T, update: SharedStateUpdate<T>): T {
  return typeof update === 'function'
    ? (update as (value: T) => T)(current)
    : update
}
