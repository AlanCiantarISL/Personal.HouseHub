import { uploadHouseholdAttachment } from '../../lib/household-attachments'

export const inventoryPhotoTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']

/**
 * Downscales and re-encodes a product photo into a data URL stored on the inventory item.
 *
 * Photos live inline in the shared inventory document rather than as uploads, which is what
 * lets any household member save one without Parent Mode. That document has a server-side
 * ceiling, so keeping the encoded size small matters more here than absolute fidelity.
 */
export async function readInventoryPhoto(file: File, maxEdge = 1200, quality = 0.82) {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const result = new window.Image()
    result.onload = () => resolve(result)
    result.onerror = () => reject(new Error('The product photo could not be read.'))
    result.src = dataUrl
  })
  const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', quality)
}

/**
 * Moves a temporary inline preview into managed server storage before the Inventory document is
 * saved. Existing relative or remote URLs pass through unchanged.
 */
export async function persistInventoryPhoto(
  itemId: string,
  photoUrl: string,
  parentModeToken: string | null,
) {
  const clean = photoUrl.trim()
  if (!clean.startsWith('data:image/')) return clean

  const response = await fetch(clean)
  const content = await response.blob()
  if (!content.size || !content.type.startsWith('image/')) {
    throw new Error('The selected product photo could not be prepared for upload.')
  }
  const file = new File([content], `${itemId}.jpg`, { type: content.type })
  const stored = await uploadHouseholdAttachment('inventory', itemId, file, parentModeToken)
  return stored.contentUrl
}
