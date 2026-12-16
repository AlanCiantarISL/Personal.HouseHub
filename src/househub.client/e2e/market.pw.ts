import type { APIRequestContext, Page } from '@playwright/test'
import type { InventoryPrototypeState } from '../src/lib/inventory-prototype'
import { test, expect } from './household'

const path = '/api/household-data/inventory'
const fixture = (): InventoryPrototypeState => ({
  items: [
    { id: 'm', name: 'Whole milk', brand: 'Meadow', category: 'Fridge', quantity: 1, unit: 'carton',
      barcode: '0123456789012', packageSize: '1 L', lowAt: 1, emoji: '', pamaAisle: 7, photoUrl: '/demo/inventory/milk.jpeg' },
    { id: 'r', name: 'Basmati rice', category: 'Pantry', quantity: 2, unit: 'bags', lowAt: 1, emoji: '',
      pamaAisle: 3, onlyAtStoreIds: ['pama'], note: 'For curry nights', packageSize: '1 kg' },
    { id: 'c', name: 'Cherry tomatoes', category: 'Fruit & Veg', quantity: 0, unit: 'packs', lowAt: 2, emoji: '', pamaAisle: 1 },
    { id: 'd', name: 'Dishwasher tablets', category: 'Household', quantity: 2, unit: 'packs', lowAt: 1, emoji: '', pamaAisle: 11 },
    { id: 'b', name: 'Bananas', category: 'Fruit & Veg', quantity: 2, unit: 'pieces', lowAt: 2, emoji: '', pamaAisle: 1 },
    { id: 'p', name: 'Penne', category: 'Pantry', quantity: 3, unit: 'packs', lowAt: 1, emoji: '', pamaAisle: 3 },
    { id: 'y', name: 'Greek yoghurt', category: 'Fridge', quantity: 2, unit: 'pots', lowAt: 1, emoji: '', pamaAisle: 7,
      expiresOn: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10), packageSize: '400 g' },
  ],
  shopping: [
    { id: 'm-want', sourceItemId: 'm', name: 'Whole milk', quantity: 3, checked: false },
    { id: 'b-want', sourceItemId: 'b', name: 'Bananas', quantity: 6, checked: false },
    { id: 'p-want', sourceItemId: 'p', name: 'Penne', quantity: 1, checked: false },
    { id: 'c-want', sourceItemId: 'c', name: 'Cherry tomatoes', quantity: 1, checked: false },
    { id: 'd-want', sourceItemId: 'd', name: 'Dishwasher tablets', quantity: 1, checked: false },
    { id: 'y-want', sourceItemId: 'y', name: 'Greek yoghurt', quantity: 2, checked: false },
  ],
})

const read = async (request: APIRequestContext, origin: string) => {
  const response = await request.get(origin + path)
  expect(response.ok()).toBe(true)
  return (await response.json()).data as InventoryPrototypeState
}

async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready)
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: test.info().outputPath(name + '.png'), animations: 'disabled' })
}

test.beforeEach(async ({ request, household }) => {
  const response = await request.put(household.origin + path, { data: { expectedRevision: null, data: fixture() } })
  expect(response.ok()).toBe(true)
})

test('groceries: exact keyboard add reuses inventory; a partial search never creates a duplicate', async ({ household, page, request }) => {
  const { origin } = household
  await page.goto(origin + '/shopping')
  const search = page.getByLabel('Find or add an item')
  await expect(search).toBeVisible()
  await capture(page, 'market-home')
  await page.getByRole('button', { name: 'Edit request for Penne' }).click()
  const item = page.getByRole('dialog', { name: 'List item' })
  await item.getByRole('button', { name: 'Remove from list' }).click()
  await item.getByRole('button', { name: 'Remove item' }).click()
  await expect(item).toHaveCount(0)
  const removed = await read(request, origin)
  expect(removed.shopping.some((line) => line.sourceItemId === 'p')).toBe(false)
  expect(removed.items.find((product) => product.id === 'p')?.quantity).toBe(3)
  await search.fill('Basma')
  await search.press('Enter')
  await expect(search).toHaveValue('Basma')
  await expect(page.getByRole('button', { name: /Add Basmati rice to shopping/ })).toBeVisible()
  await search.fill('Basmati rice')
  await page.getByLabel('Quantity', { exact: true }).fill('2')
  await search.press('Enter')
  await expect(search).toHaveValue('')
  const saved = await read(request, origin)
  expect(saved.items).toHaveLength(7)
  expect(saved.shopping.filter((line) => line.sourceItemId === 'r')).toMatchObject([{ quantity: 2 }])
  await page.getByRole('link', { name: /LIDL/ }).click()
  await expect(page.getByRole('button', { name: /Whole milk.*Cross off/ })).toBeVisible()
  await expect(page.getByText('Basmati rice')).toHaveCount(0)
})

test('groceries: edit the walking order in the shop, then resume after a reload', async ({ household, page }) => {
  await page.goto(household.origin + '/shopping/supermarket/pama')
  const wanted = page.getByRole('tab', { name: /To buy/ })
  await expect(wanted).toHaveAttribute('aria-selected', 'true')
  const scan = page.getByRole('button', { name: 'Scan product' })
  const box = await scan.boundingBox()
  expect(box?.width).toBeGreaterThanOrEqual(44)
  expect(box?.height).toBeGreaterThanOrEqual(44)
  expect(box?.height).toBeLessThan(62)
  await capture(page, 'market-walk')
  await wanted.press('End')
  const aisles = page.getByRole('tab', { name: 'Aisles' })
  await expect(aisles).toBeFocused()
  await expect(aisles).toHaveAttribute('aria-selected', 'true')
  await aisles.press('Home')
  await expect(wanted).toBeFocused()
  await page.getByRole('button', { name: 'Edit walking order' }).click()
  const section = page.getByLabel('New aisle or section')
  await section.fill('Bakery')
  await section.press('Enter')
  await page.getByRole('button', { name: 'Move Aisle 3 up' }).click()
  await capture(page, 'market-route')
  await page.getByRole('button', { name: 'Save walking order' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.aisle-group__bar').first()).toHaveText('Aisle 3')
  await page.getByRole('button', { name: 'Edit walking order' }).click()
  await expect(page.getByRole('button', { name: 'Move Bakery up' })).toBeVisible()
})

test('groceries: stock undo removes only the automatic line; editing preserves store restrictions', async ({ household, page, request }) => {
  const { origin, pin } = household
  await page.goto(origin + '/inventory')
  const useRice = page.getByRole('button', { name: 'Use one Basmati rice' })
  await expect(useRice).toBeVisible()
  await capture(page, 'market-stock')
  const before = await read(request, origin)
  await useRice.click()
  await expect(page.getByText(/Basmati rice: 1 left/)).toContainText('added to list')
  expect((await read(request, origin)).shopping).toHaveLength(before.shopping.length + 1)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect.poll(() => read(request, origin)).toEqual(before)
  await page.getByRole('button', { name: 'Edit Basmati rice' }).click()
  await page.getByLabel('Parent PIN').fill(pin)
  await page.getByRole('button', { name: 'Unlock protected actions' }).click()
  const form = page.getByRole('dialog', { name: 'Edit product' })
  await expect(form).toBeVisible()
  await capture(page, 'market-edit')
  await form.getByText('Brand, barcode & notes').click()
  await expect(form.getByLabel('Notes', { exact: true })).toHaveValue('For curry nights')
  await form.getByLabel('Name', { exact: true }).fill('Brown basmati rice')
  await form.getByRole('button', { name: 'Save changes' }).click()
  await expect(form).toHaveCount(0)
  const updated = (await read(request, origin)).items.find((item) => item.id === 'r')
  expect(updated).toMatchObject({ ...before.items.find((item) => item.id === 'r'), name: 'Brown basmati rice' })
  expect(updated?.placements).toBeUndefined()
})
