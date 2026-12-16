import { apiRequest } from '../api/client'

export type HouseholdAttachmentModule = 'warranty' | 'pet' | 'vehicle' | 'inventory'

export interface HouseholdAttachment {
  id: string
  module: HouseholdAttachmentModule
  recordId: string
  fileName: string
  contentType: string
  sizeBytes: number
  uploadedAtUtc: string
  contentUrl: string
}

export function listHouseholdAttachments(module: HouseholdAttachmentModule, recordId?: string) {
  const query = new URLSearchParams({ module })
  if (recordId) query.set('recordId', recordId)
  return apiRequest<HouseholdAttachment[]>(`/api/attachments?${query}`)
}

export function uploadHouseholdAttachment(
  module: HouseholdAttachmentModule,
  recordId: string,
  file: File,
  parentModeToken: string | null,
) {
  return apiRequest<HouseholdAttachment>(
    `/api/attachments/${module}/${encodeURIComponent(recordId)}`,
    {
      method: 'PUT',
      parentModeToken,
      body: file,
      headers: {
        'Content-Type': file.type,
        'X-File-Name': encodeURIComponent(file.name),
      },
    },
  )
}

export function deleteHouseholdAttachment(id: string, parentModeToken: string | null) {
  return apiRequest<void>(`/api/attachments/${id}`, {
    method: 'DELETE',
    parentModeToken,
  })
}

export function formatAttachmentSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
