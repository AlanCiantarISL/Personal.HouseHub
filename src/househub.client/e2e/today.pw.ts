import type { APIRequestContext, Page } from '@playwright/test'
import { test, expect } from './household'

const shopping = '/api/household-data/inventory'
const now = '2026-12-16T08:12:00Z'

async function save(request: APIRequestContext, url: string, value: unknown) {
  const result = await request.put(url, { data: { data: value, expectedRevision: null } })
  expect(result.ok()).toBe(true)
}

function inventory() {
  const items = ['Fresh milk', 'Greek yoghurt', 'Apples', 'Sourdough', 'Honey', 'Penne', 'Green tea'].map((name, i) => ({
    name, id: 'item-' + i, category: i < 2 ? 'Fridge' : 'Pantry', lowAt: 1, unit: 'pack', quantity: i % 4 === 1 ? 1 : 4,
    emoji: '', ...(i === 1 ? { expiresOn: '2026-12-18' } : {}),
  }))
  return {
    items, shopping: items.slice(0, 5).map((item, i) => ({
      name: item.name, sourceItemId: item.id, id: 'list-' + i, quantity: i === 0 ? 2 : 1, checked: false,
    })),
  }
}

async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready)
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  if (name === 'menu') await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1')
  await page.screenshot({ path: test.info().outputPath(name + '.png'), animations: 'disabled' })
}

test('wall: neutral counts, calendar and responsive layouts with a synthetic household', async ({ request, page, household }) => {
  const { origin, pin } = household
  const login = await request.post(origin + '/api/parent-mode/unlock', { data: { pin } })
  const { token } = await login.json()
  const record = await request.post(origin + '/api/medicines', {
    headers: { 'X-Parent-Mode': token },
    data: { name: 'Private fixture', status: 'Low', reason: 'Must not appear on the wall' },
  })
  expect(record.ok()).toBe(true)
  await save(request, origin + shopping, inventory())
  await save(request, origin + '/api/household-data/lists', [{
    id: 'home', name: 'Planning', tasks: ['Note one', 'Note two', 'Note three'].map((text, i) => ({ id: 't' + i, text, completed: false })),
  }])
  await page.clock.setFixedTime(new Date(now))
  // Only external calendar, weather and device readings use example values. Stock, lists, and the
  // anonymous cabinet overview above are persisted through the real loopback API.
  await page.route('**/api/status-bar', route => route.fulfill({ json: {
    appliance: { state: 'Connected', isRunning: false, isReady: false },
    homeBattery: { state: 'Connected', percentage: 78 },
    audiBattery: { state: 'Connected', percentage: 82 },
    solar: { state: 'Connected', watts: 1850 },
    devices: { state: 'Connected', lowestPercentage: 54, lowCount: 0, devices: [
      { id: 'tab', displayName: 'Kitchen tablet', kind: 'tablet', percentage: 54 },
    ] },
  } }))
  await page.route('**/api/dashboard/today', async route => {
    const response = await route.fetch()
    const base = await response.json()
    const events = ['School concert', 'Swimming lesson', 'Dinner with friends'].map((title, i) => ({
      id: String(i), title, startsAt: ['2026-12-16T10:00:00Z', '2026-12-16T14:30:00Z', '2026-12-16T18:00:00Z'][i],
      isAllDay: false, endsAt: null, description: 'Private notes', familyMember: 'Not on the wall',
    }))
    await route.fulfill({ json: {
      ...base, today: { state: 'Connected', isLiveData: true, events, additionalEventCount: 0 },
      tomorrow: { state: 'Connected', isLiveData: true, events: [], additionalEventCount: 0 },
      weather: { state: 'Connected', isLiveData: true, temperatureC: 17, condition: 'Sunny' },
    } })
  })
  await page.goto(origin)
  await expect(page.getByText('School concert')).toBeVisible()
  await expect(page.getByText('5 to buy')).toBeVisible()
  await expect(page.getByText('1 to check')).toBeVisible()
  await expect(page.getByText('3 to do')).toBeVisible()
  await expect(page.getByText('Connected', { exact: true })).toBeVisible()
  await expect(page.locator('body')).not.toContainText(/Private fixture|Not on the wall|Note one|Private notes/)
  await expect(page.getByRole('button', { name: /Devices, lowest/ })).toBeVisible()
  await capture(page, 'today')
  if (test.info().project.name === 'tablet') {
    await page.setViewportSize({ width: 820, height: 1180 })
    await capture(page, 'today-ipad-portrait')
    await page.setViewportSize({ width: 1180, height: 820 })
    await capture(page, 'today-ipad-landscape')
  }
  await page.getByRole('button', { name: 'Tomorrow' }).click()
  await expect(page.getByText('No plans tomorrow')).toBeVisible()
  await page.getByRole('button', { name: 'Today' }).click()
  await expect(page.getByText('Swimming lesson')).toBeVisible()
  await page.getByRole('button', { name: 'All pages' }).click()
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Lists' })).toBeVisible()
  await capture(page, 'menu')
  await page.getByRole('dialog').getByRole('link', { name: 'Lists' }).click()
  await expect(page.getByText('Note one')).toBeVisible()
  await capture(page, 'lists')
})

test('today: add existing stock and a new product to the real shared list', async ({ request, page, household }) => {
  const { origin } = household
  await save(request, origin + shopping, inventory())
  await page.goto(origin)
  const add = page.getByRole('button', { name: 'Add grocery' })
  await add.click()
  const field = page.getByLabel('Find or add an item')
  await field.fill('fresh')
  await page.getByRole('button', { name: /Add Fresh milk to shopping/ }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await add.click()
  await field.fill('Oat crackers')
  await page.getByRole('button', { name: /Create .*Oat crackers/ }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('6 to buy')).toBeVisible()
  const state = (await (await request.get(origin + shopping)).json()).data as ReturnType<typeof inventory>
  expect(state.shopping.filter(line => line.sourceItemId === 'item-0')).toMatchObject([{ quantity: 3 }])
  expect(state.items.filter(item => item.name === 'Oat crackers')).toMatchObject([{ quantity: 0 }])
  await page.reload()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('6 to buy')).toBeVisible()
})

test('today: cancel, unlock, continue to the chosen form once and lock again', async ({ page, household }) => {
  await page.goto(household.origin)
  await page.getByRole('button', { name: 'Add event' }).click()
  await expect(page.getByLabel('Parent PIN')).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Close dialog' }).click()
  await page.getByRole('button', { name: 'Add expense' }).click()
  await page.getByLabel('Parent PIN').fill(household.pin)
  await page.getByRole('button', { name: 'Unlock protected actions' }).click()
  await expect(page.getByRole('dialog', { name: 'Add an expense' })).toBeVisible()
  await page.getByLabel('What was it?').fill('House supplies')
  await page.getByLabel('Amount (EUR)').fill('14.50')
  await page.getByRole('button', { name: 'Save in House Hub' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('House supplies')).toBeVisible()
  await page.reload()
  await expect(page.getByText('House supplies')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Lock Parent Mode' }).click()
  await expect(page.getByRole('button', { name: 'Unlock Parent Mode' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Add event' })).toBeVisible()
})

test('today: inaccessible data is never displayed as an empty healthy household', async ({ page, household }) => {
  await page.route('**/api/medicines/summary', route => route.fulfill({ status: 503, body: '' }))
  await page.route('**/api/household-data/inventory', route => route.fulfill({ status: 503, body: '' }))
  await page.route('**/api/household-sync', route => route.abort())
  await page.goto(household.origin)
  await expect(page.getByText(/House Hub is offline/)).toBeVisible()
  await expect(page.getByText('Check connection', { exact: true })).toHaveCount(3)
  await expect(page.getByRole('button', { name: 'Add grocery' })).toBeDisabled()
  await expect(page.getByText(/No alerts|List clear|Stock looks good/)).toHaveCount(0)
  await page.unroute('**/api/household-sync')
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByText('Connected', { exact: true })).toBeVisible()
})

test('kitchen check: one used, auto-restocked, then undone without losing the list', async ({ page, request, household }) => {
  const origin = household.origin
  const stock = inventory()
  const item = stock.items[6]!
  item.quantity = 2
  await save(request, origin + shopping, stock)
  await page.goto(origin)
  await page.getByRole('button', { name: 'Kitchen check' }).click()
  const drawer = page.getByRole('dialog', { name: 'Kitchen check' })
  await drawer.getByLabel('Find a product at home').fill('tea')
  await drawer.getByRole('button', { name: 'Use one Green tea' }).click()
  await expect(drawer.getByRole('status')).toContainText('Added to shopping')
  await expect(page.getByText('6 to buy')).toHaveCount(1)
  await drawer.getByRole('button', { name: 'Undo' }).click()
  await expect(drawer.getByRole('status')).toContainText('Use')
  await drawer.getByRole('button', { name: 'Close drawer' }).click()
  const saved = (await (await request.get(origin + shopping)).json()).data
  expect(saved.items[6].quantity).toBe(2)
  expect(saved.shopping).toHaveLength(5)
})
