import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  HouseholdDataConflictError,
  applySharedStateUpdate,
  householdDataTransport,
  type HouseholdDataEnvelope,
  type HouseholdDataKey,
  type HouseholdDataTransport,
  type SharedStateUpdate,
} from './shared-household-state'

export interface SharedHouseholdStateOptions {
  pollIntervalMs?: number | false
  transport?: HouseholdDataTransport
}

export interface SharedHouseholdStateResult<T> {
  value: T
  setValue: (update: SharedStateUpdate<T>) => void
  /** For flows that must not announce success until the server has acknowledged the update. */
  saveValue: (update: SharedStateUpdate<T>) => Promise<T>
  loading: boolean
  saving: boolean
  error: Error | null
  saveError: Error | null
  refresh: () => Promise<void>
}

const defaultPollIntervalMs = 10_000

export function useSharedHouseholdState<T>(
  key: HouseholdDataKey,
  fallback: T | (() => T),
  options: SharedHouseholdStateOptions = {},
): SharedHouseholdStateResult<T> {
  const queryClient = useQueryClient()
  const transport = options.transport ?? householdDataTransport
  const queryKey = ['household-data', key] as const
  const fallbackRef = useRef<T>(resolveFallback(fallback))
  const confirmedRef = useRef<HouseholdDataEnvelope<T> | null>(null)
  const latestValueRef = useRef<T>(fallbackRef.current)
  const queueRef = useRef<Promise<void>>(Promise.resolve())
  const latestSequenceRef = useRef(0)
  const pendingCountRef = useRef(0)
  const transportRef = useRef(transport)
  const [optimisticValue, setOptimisticValue] = useState<T | undefined>()
  const [pendingCount, setPendingCount] = useState(0)
  const [operationError, setOperationError] = useState<Error | null>(null)

  transportRef.current = transport

  const query = useQuery({
    queryKey,
    queryFn: () => transportRef.current.get<T>(key),
    refetchInterval: () => pendingCountRef.current > 0
      ? false
      : options.pollIntervalMs === false
        ? false
        : options.pollIntervalMs ?? defaultPollIntervalMs,
    refetchOnWindowFocus: true,
  })

  useEffect(() => {
    if (query.data === undefined) return
    if (query.data === null && confirmedRef.current !== null) return
    if (query.data && confirmedRef.current && query.data.revision < confirmedRef.current.revision) return
    confirmedRef.current = query.data
    if (pendingCountRef.current === 0) {
      const next = query.data?.data ?? fallbackRef.current
      latestValueRef.current = next
      setOptimisticValue(undefined)
    }
  }, [query.data])

  const saveValue = useCallback((update: SharedStateUpdate<T>) => {
    const immediate = applySharedStateUpdate(latestValueRef.current, update)
    latestValueRef.current = immediate
    setOptimisticValue(immediate)
    setOperationError(null)
    const sequence = ++latestSequenceRef.current
    incrementPending()

    const commit = async (current: HouseholdDataEnvelope<T> | null) => {
      const outgoing = applySharedStateUpdate(current?.data ?? fallbackRef.current, update)
      if (sequence === latestSequenceRef.current) {
        latestValueRef.current = outgoing
        setOptimisticValue(outgoing)
      }

      // A stale selection or an already recorded receipt can be a no-op on rebase.
      // Keep that version in the cache without creating a spurious new revision.
      const saved = current && Object.is(outgoing, current.data)
        ? current
        : await transportRef.current.put(key, outgoing, current?.revision ?? null)
      acceptSavedRecord(saved, sequence)
      return saved.data
    }

    const save = async () => {
      try {
        return await commit(confirmedRef.current)
      } catch (error) {
        if (!(error instanceof HouseholdDataConflictError)) throw error
        confirmedRef.current = await transportRef.current.get<T>(key)
        return commit(confirmedRef.current)
      }
    }

    const result = queueRef.current.then(save)
    queueRef.current = result
      .then(() => undefined)
      .catch((error: unknown) => {
        setOperationError(asError(error))
        if (sequence === latestSequenceRef.current) {
          const confirmed = confirmedRef.current?.data ?? fallbackRef.current
          latestValueRef.current = confirmed
          setOptimisticValue(undefined)
          void queryClient.invalidateQueries({ queryKey })
        }
      })
      .finally(decrementPending)
    return result

    function acceptSavedRecord(saved: HouseholdDataEnvelope<T>, savedSequence: number) {
      confirmedRef.current = saved
      queryClient.setQueryData(queryKey, saved)
      if (savedSequence === latestSequenceRef.current) {
        latestValueRef.current = saved.data
        setOptimisticValue(undefined)
      }
    }
  }, [key, queryClient])

  const setValue = useCallback((update: SharedStateUpdate<T>) => {
    // The queue already handles failed writes and rolls back the optimistic view.
    void saveValue(update)
  }, [saveValue])

  const refresh = useCallback(async () => {
    setOperationError(null)
    await queryClient.invalidateQueries({ queryKey })
  }, [queryClient, queryKey])

  const value = optimisticValue ?? query.data?.data ?? fallbackRef.current
  const queryError = query.error instanceof Error ? query.error : null

  return {
    value,
    setValue,
    saveValue,
    loading: query.isLoading,
    saving: pendingCount > 0,
    error: queryError,
    saveError: operationError,
    refresh,
  }

  function incrementPending() {
    pendingCountRef.current += 1
    setPendingCount(pendingCountRef.current)
  }

  function decrementPending() {
    pendingCountRef.current = Math.max(0, pendingCountRef.current - 1)
    setPendingCount(pendingCountRef.current)
  }
}

function resolveFallback<T>(fallback: T | (() => T)): T {
  return typeof fallback === 'function'
    ? (fallback as () => T)()
    : fallback
}

function asError(error: unknown) {
  return error instanceof Error ? error : new Error('House Hub could not save this household data.')
}
