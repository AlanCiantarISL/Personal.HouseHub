import { useEffect, useRef } from 'react'
import { useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { apiRequest } from '../api/client'

export interface HouseholdCursor {
  epoch: string
  changes: Record<string, number>
}

export function changedQueries(before: HouseholdCursor | undefined, after: HouseholdCursor): QueryKey[] {
  const keys: QueryKey[] = []
  if (before && before.epoch !== after.epoch) {
    return ['household-data', 'settings', 'medicines', 'cabinet-overview', 'household-attachments',
      'global-search', 'dashboard'].map((key) => [key])
  }
  for (const [area, version] of Object.entries(after.changes)) {
    if (version === before?.changes[area]) continue
    if (area === 'medicines') keys.push(['medicines'], ['cabinet-overview'])
    else if (area === 'attachments') keys.push(['household-attachments'])
    else if (area === 'settings') keys.push(['settings'])
    else keys.push(['household-data', area])
  }
  if (keys.some(([key]) => key === 'household-data')) keys.push(['global-search'])
  if (keys.some(([key, area]) => key === 'medicines' || key === 'settings'
    || ['upkeep', 'pets', 'warranties', 'chores', 'kids'].includes(String(area)))) keys.push(['dashboard'])
  return keys
}

// Only the revision hints are polled. A hidden phone catches up on foreground;
// no private content or pending writes are stored in the browser.
export function useHouseholdSync() {
  const client = useQueryClient()
  const previous = useRef<HouseholdCursor | undefined>(undefined)
  const failures = useRef(0)
  const check = useQuery({
    queryKey: ['household-sync'],
    queryFn: async () => {
      try {
        const cursor = await apiRequest<HouseholdCursor>('/api/household-sync', {
          cache: 'no-store', signal: AbortSignal.timeout(6_000),
        })
        if (!cursor?.epoch || !cursor.changes) throw new Error('HouseHub did not answer.')
        failures.current = 0
        return cursor
      } catch (error) {
        failures.current++
        throw error
      }
    },
    networkMode: 'always',
    refetchInterval: (query) => {
      if (query.state.status !== 'error') return 3_000
      // An offline browser may still reach the local Green: try once, then
      // wait for reconnect, foreground or Retry. Back off if only the API is down.
      if (!navigator.onLine) return false
      return Math.min(60_000, 4_000 * 2 ** failures.current)
    },
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    retry: false,
    staleTime: 0,
  })

  const recovering = useRef(false)
  useEffect(() => {
    if (check.isError) {
      recovering.current = true
      return
    }
    if (!check.data) return
    if (recovering.current) {
      recovering.current = false
      void client.invalidateQueries({
        predicate: (query) => query.state.status === 'error' && query.queryKey[0] !== 'household-sync',
      })
    }
    const keys = changedQueries(previous.current, check.data)
    previous.current = check.data
    for (const queryKey of keys) void client.invalidateQueries({ queryKey })
  }, [check.data, check.isError, client])

  return {
    status: check.isError ? 'offline' as const : check.isPending ? 'connecting' as const : 'online' as const,
    lastCheckedAt: check.dataUpdatedAt ? new Date(check.dataUpdatedAt) : null,
    retry: () => { void check.refetch() },
  }
}
