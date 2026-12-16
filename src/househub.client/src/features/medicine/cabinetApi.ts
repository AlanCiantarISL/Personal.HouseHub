import { ApiError, apiRequest } from '../../api/client'
import type { MedicineItem, MedicineUpsertRequest } from '../../api/types'

export type FileChange = File | 'remove' | null
export type Attachment = 'photo' | 'prescription'

export function changedElsewhere(error: unknown) {
  return error instanceof ApiError && [404, 409, 412].includes(error.status)
}

export function cabinetApi(token: string, onExpired: () => void) {
  async function send<T>(path: string, options: RequestInit, version?: string) {
    try {
      return await apiRequest<T>('/api/medicines' + path, {
        ...options,
        headers: { ...options.headers, ...(version && { 'If-Match': '"' + version + '"' }) },
        parentModeToken: token,
        cache: 'no-store',
      })
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onExpired()
      throw error
    }
  }

  return {
    save: (item: MedicineItem | null, values: MedicineUpsertRequest) =>
      send<MedicineItem>(item ? '/' + item.id : '', {
        method: item ? 'PUT' : 'POST',
        body: JSON.stringify(values),
      }, item?.updatedAtUtc),
    update: (item: MedicineItem, patch: { status: MedicineItem['status'] } | { hidden: boolean }) =>
      send<MedicineItem>('/' + item.id + ('hidden' in patch ? '/hidden' : '/status'), {
        method: 'PATCH', body: JSON.stringify(patch),
      }, item.updatedAtUtc),
    attach: (item: MedicineItem, part: Attachment, change: Exclude<FileChange, null>) =>
      send<MedicineItem>('/' + item.id + '/' + part, change === 'remove' ? { method: 'DELETE' }
        : { method: 'PUT', body: change, headers: { 'Content-Type': change.type } }, item.updatedAtUtc),
    remove: (item: MedicineItem) => send<void>('/' + item.id, { method: 'DELETE' }, item.updatedAtUtc),
    async media(path: string, signal: AbortSignal) {
      // Only a local, server-generated cabinet URL may receive the parent header.
      if (!/^\/uploads\/medicines\/[\w-]+\.(?:png|jpe?g|webp|pdf)$/i.test(path)) throw new Error('Invalid attachment.')
      const response = await fetch(path, {
        signal, headers: { 'X-Parent-Mode': token }, cache: 'no-store', mode: 'same-origin', redirect: 'error',
      })
      if (response.status === 401) onExpired()
      if (!response.ok) throw new Error('Attachment unavailable.')
      return response.blob()
    },
  }
}

export type CabinetApi = ReturnType<typeof cabinetApi>
