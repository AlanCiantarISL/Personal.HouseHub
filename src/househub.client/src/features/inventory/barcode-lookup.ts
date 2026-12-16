import { resolveInventoryCategory, type InventoryItem } from '../../lib/inventory-prototype'

export interface BarcodeProduct {
  name: string
  brand?: string | null
  packageSize?: string | null
  category?: string | null
  suggestedCategory?: string | null
  photoUrl?: string | null
  imageUrl?: string | null
  provider: string
  sourceUrl?: string | null
  attribution?: string | null
}

export interface BarcodeLookupResponse {
  barcode: string
  status: 'existing' | 'found' | 'notFound'
  existingItemId?: string | null
  product?: BarcodeProduct | null
  warnings?: string[]
}

export interface BarcodeProductReview {
  barcode: string
  name: string
  brand: string
  packageSize: string
  category: string
  photoUrl: string
  quantity: number
  lowAt: number
  unit: string
  pamaAisle: string
  provider: string
  sourceUrl: string
  attribution: string
}

export const supportedBarcodeLengths = [8, 12, 13, 14] as const

export function normalizeBarcode(value: string) {
  return value.trim().replace(/\s+/g, '')
}

export function isSupportedBarcode(value: string) {
  const normalized = normalizeBarcode(value)
  return /^\d+$/.test(normalized)
    && supportedBarcodeLengths.some((length) => normalized.length === length)
}

export function getBarcodeValidationMessage(value: string, required = false) {
  const normalized = normalizeBarcode(value)
  if (!normalized) return required ? 'Enter the barcode number.' : null
  if (!/^\d+$/.test(normalized)) return 'Use numbers only—do not include spaces or dashes.'
  if (!isSupportedBarcode(normalized)) return 'Barcode numbers must contain exactly 8, 12, 13, or 14 digits.'
  return null
}

export function canonicalBarcode(value: string) {
  const normalized = normalizeBarcode(value)
  return isSupportedBarcode(normalized) ? normalized.padStart(14, '0') : normalized
}

export function findInventoryItemByBarcode(items: InventoryItem[], barcode: string) {
  const canonical = canonicalBarcode(barcode)
  if (!canonical) return undefined
  return items.find((item) => canonicalBarcode(item.barcode ?? '') === canonical)
}

export function findInventoryBarcodeConflict(
  items: InventoryItem[],
  barcode: string,
  currentItemId?: string,
) {
  if (!isSupportedBarcode(barcode)) return undefined
  const canonical = canonicalBarcode(barcode)
  return items.find((item) => item.id !== currentItemId
    && canonicalBarcode(item.barcode ?? '') === canonical)
}

export function createLocalExistingLookup(item: InventoryItem): BarcodeLookupResponse {
  return {
    barcode: item.barcode ?? '',
    status: 'existing',
    existingItemId: item.id,
    product: null,
    warnings: [],
  }
}

export function createBarcodeProductReview(
  response: BarcodeLookupResponse,
  availableCategories: string[],
): BarcodeProductReview {
  const product = response.product
  return {
    barcode: normalizeBarcode(response.barcode),
    name: product?.name?.trim() ?? '',
    brand: product?.brand?.trim() ?? '',
    packageSize: product?.packageSize?.trim() ?? '',
    category: mapLookupCategory(product?.suggestedCategory ?? product?.category, availableCategories),
    photoUrl: product?.photoUrl?.trim() ?? product?.imageUrl?.trim() ?? '',
    quantity: 1,
    lowAt: 1,
    unit: 'item',
    pamaAisle: '',
    provider: product?.provider?.trim() || 'Product lookup',
    sourceUrl: product?.sourceUrl?.trim() ?? '',
    attribution: product?.attribution?.trim() ?? '',
  }
}

export function createInventoryItemFromBarcodeReview(
  review: BarcodeProductReview,
  id: string,
  importedAt = new Date().toISOString(),
): InventoryItem {
  const barcodeError = getBarcodeValidationMessage(review.barcode, true)
  if (barcodeError) throw new Error(barcodeError)
  const aisle = review.pamaAisle.trim() === '' ? undefined : Number(review.pamaAisle)
  return {
    id,
    name: review.name.trim(),
    category: review.category.trim() || 'Uncategorized',
    quantity: Math.max(0, review.quantity),
    lowAt: Math.max(0, review.lowAt),
    unit: review.unit.trim() || 'item',
    emoji: categoryEmoji(review.category),
    barcode: normalizeBarcode(review.barcode),
    ...(review.brand.trim() ? { brand: review.brand.trim() } : {}),
    ...(review.packageSize.trim() ? { packageSize: review.packageSize.trim() } : {}),
    ...(review.photoUrl.trim() ? { photoUrl: review.photoUrl.trim() } : {}),
    ...(aisle !== undefined && Number.isInteger(aisle) && aisle >= 0 ? { pamaAisle: aisle } : {}),
    productLookup: {
      provider: review.provider,
      ...(review.sourceUrl ? { sourceUrl: review.sourceUrl } : {}),
      ...(review.attribution ? { attribution: review.attribution } : {}),
      importedAt,
    },
  }
}

export function mapLookupCategory(value: string | null | undefined, availableCategories: string[]) {
  return resolveInventoryCategory(value, availableCategories)
}

function categoryEmoji(category: string) {
  const normalized = category.toLocaleLowerCase()
  if (normalized.includes('frozen') || normalized.includes('freezer')) return '❄️'
  if (normalized.includes('dairy') || normalized.includes('fridge')) return '🥛'
  if (normalized.includes('fruit') || normalized.includes('produce')) return '🥕'
  if (normalized.includes('bakery')) return '🍞'
  if (normalized.includes('drink')) return '🥤'
  if (normalized.includes('snack')) return '🍿'
  if (normalized.includes('toiletr') || normalized.includes('beauty')) return '🧴'
  if (normalized.includes('household')) return '🧽'
  return '📦'
}
