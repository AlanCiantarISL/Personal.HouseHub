import { describe, expect, it } from 'vitest'
import type { InventoryItem } from '../../lib/inventory-prototype'
import {
  canonicalBarcode,
  createBarcodeProductReview,
  createInventoryItemFromBarcodeReview,
  findInventoryBarcodeConflict,
  findInventoryItemByBarcode,
  getBarcodeValidationMessage,
  isSupportedBarcode,
  mapLookupCategory,
  normalizeBarcode,
  type BarcodeLookupResponse,
} from './barcode-lookup'

describe('inventory barcode helpers', () => {
  it('normalizes manual spacing and compares numeric codes as GTIN-14', () => {
    expect(normalizeBarcode(' 5053 990183197 ')).toBe('5053990183197')
    expect(canonicalBarcode('5053990183197')).toBe('05053990183197')

    const item = inventoryItem({ barcode: '5053990183197' })
    expect(findInventoryItemByBarcode([item], '05053990183197')).toBe(item)
  })

  it('only accepts exact supported EAN, UPC, and GTIN lengths', () => {
    expect(isSupportedBarcode('12345678')).toBe(true)
    expect(isSupportedBarcode('012345678905')).toBe(true)
    expect(isSupportedBarcode('5053990183197')).toBe(true)
    expect(isSupportedBarcode('05053990183197')).toBe(true)
    expect(isSupportedBarcode('123456789')).toBe(false)
    expect(isSupportedBarcode('12345678901')).toBe(false)
    expect(isSupportedBarcode('1234-5678')).toBe(false)
    expect(getBarcodeValidationMessage('123456789')).toContain('8, 12, 13, or 14')
    expect(getBarcodeValidationMessage('', false)).toBeNull()
    expect(getBarcodeValidationMessage('', true)).toBe('Enter the barcode number.')
  })

  it('finds a canonical duplicate while excluding the item currently being edited', () => {
    const existing = inventoryItem({ id: 'existing', barcode: '5053990183197' })
    const other = inventoryItem({ id: 'other', barcode: '12345678' })

    expect(findInventoryBarcodeConflict([existing, other], '05053990183197')?.id).toBe('existing')
    expect(findInventoryBarcodeConflict([existing, other], '05053990183197', 'existing')).toBeUndefined()
  })

  it('maps provider categories into the categories already used by the household', () => {
    const categories = ['Fridge', 'Freezer', 'Snacks', 'Household', 'Pantry']
    expect(mapLookupCategory('frozen desserts', categories)).toBe('Freezer')
    expect(mapLookupCategory('Chocolate snacks', categories)).toBe('Snacks')
    expect(mapLookupCategory('Household cleaning supplies', categories)).toBe('Household')
    expect(mapLookupCategory('Pet food', categories)).toBe('Pantry')
  })

  it('turns the real Pringles lookup into a review and saved inventory record', () => {
    const response: BarcodeLookupResponse = {
      barcode: '5053990183197',
      status: 'found',
      product: {
        name: 'Pringles Hot & Fiery Paprika Flavour',
        brand: 'Pringles',
        packageSize: '160 g',
        suggestedCategory: 'Snacks',
        photoUrl: 'https://images.openfoodfacts.org/pringles.jpg',
        provider: 'Open Food Facts',
        sourceUrl: 'https://world.openfoodfacts.org/product/5053990183197',
        attribution: 'Open Food Facts contributors',
      },
      warnings: [],
    }

    const review = createBarcodeProductReview(response, ['Pantry', 'Snacks'])
    const saved = createInventoryItemFromBarcodeReview(
      { ...review, quantity: 2, lowAt: 1, pamaAisle: '12' },
      'inventory-pringles',
      '2026-07-26T08:30:00.000Z',
    )

    expect(review.name).toBe('Pringles Hot & Fiery Paprika Flavour')
    expect(saved).toMatchObject({
      id: 'inventory-pringles',
      name: 'Pringles Hot & Fiery Paprika Flavour',
      brand: 'Pringles',
      packageSize: '160 g',
      barcode: '5053990183197',
      category: 'Snacks',
      quantity: 2,
      lowAt: 1,
      pamaAisle: 12,
      productLookup: {
        provider: 'Open Food Facts',
        importedAt: '2026-07-26T08:30:00.000Z',
      },
    })
    expect(findInventoryItemByBarcode([saved], '05053990183197')?.id).toBe('inventory-pringles')
  })

  it('keeps product lookup provenance optional but always records its provider and import time', () => {
    const review = createBarcodeProductReview({
      barcode: '12345678',
      status: 'found',
      product: {
        name: 'Local product',
        provider: 'UPCitemdb',
      },
    }, ['Pantry'])

    expect(createInventoryItemFromBarcodeReview(review, 'local', '2026-07-26T09:00:00.000Z').productLookup).toEqual({
      provider: 'UPCitemdb',
      importedAt: '2026-07-26T09:00:00.000Z',
    })
  })

  it('refuses to construct a scanned item with a partial barcode', () => {
    const review = createBarcodeProductReview({
      barcode: '123456789',
      status: 'found',
      product: {
        name: 'Partial scan',
        provider: 'Test provider',
      },
    }, ['Pantry'])

    expect(() => createInventoryItemFromBarcodeReview(review, 'invalid')).toThrow(
      'Barcode numbers must contain exactly 8, 12, 13, or 14 digits.',
    )
  })
})

function inventoryItem(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'inventory-test',
    name: 'Test product',
    category: 'Pantry',
    quantity: 1,
    lowAt: 1,
    unit: 'item',
    emoji: '📦',
    ...overrides,
  }
}
