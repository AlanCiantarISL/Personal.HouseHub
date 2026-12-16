import type { APIRequestContext, Page } from '@playwright/test'
import { test, expect } from './household'

const shopping = '/api/household-data/inventory'
const barcode = '0123456789012'
function dateFromToday(days: number) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

const fixture = () => ({
  items: [
    { id: 'm', name: 'Whole milk', brand: 'Meadow', category: 'Fridge', quantity: 1, unit: 'carton',
      barcode, packageSize: '1 L', lowAt: 1, emoji: '🥛', pamaAisle: 7, photoUrl: '/demo/inventory/milk.jpeg' },
    { id: 'p', name: 'Penne', category: 'Pantry', quantity: 2, unit: 'packs', lowAt: 1, emoji: '🍝', pamaAisle: 3 },
    { id: 'b', name: 'Bananas', category: 'Fruit & Veg', quantity: 0, unit: 'pieces', lowAt: 2, emoji: '🍌', pamaAisle: 1 },
    { id: 'y', name: 'Greek yoghurt', category: 'Fridge', quantity: 1, unit: 'pot', lowAt: 2, emoji: '🥣',
      packageSize: '450 g', expiresOn: dateFromToday(3), pamaAisle: 7 },
  ],
  shopping: [
    { id: 'want-m', sourceItemId: 'm', name: 'Whole milk', quantity: 3, checked: false },
    { id: 'want-p', sourceItemId: 'p', name: 'Penne', quantity: 1, checked: false },
    { id: 'want-b', sourceItemId: 'b', name: 'Bananas', quantity: 6, checked: false },
    { id: 'errand', name: 'Collect parcel', createdAtGroupId: 'pharmacy', quantity: 1, checked: true },
  ],
})

const read = async (api: APIRequestContext, origin: string) => {
  const response = await api.get(origin + shopping)
  expect(response.ok()).toBe(true)
  return (await response.json()).data as ReturnType<typeof fixture>
}

async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator('.main-content > div').last()).toHaveCSS('opacity', '1')
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: test.info().outputPath(name + '.png'), animations: 'disabled' })
}

test.beforeEach(async ({ request, household }) => {
  const response = await request.put(household.origin + shopping, { data: { data: fixture(), expectedRevision: null } })
  expect(response.ok()).toBe(true)
})

test('camera: one scan buys one of three; undo restores both quantities', async ({ household, page, request, browserName }) => {
  // WebKit on Windows lacks media streams. Never fake a decoded result.
  // The typed-EAN purchase and undo test below runs in both engines.
  if (browserName === 'webkit') {
    const canStream = await page.evaluate(() =>
      typeof MediaStream !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function')
    test.skip(!canStream, 'This WebKit build cannot stream synthetic video frames')
  }
  // Synthetic EAN-13 0123456789012. ZXing still has to decode real video frames.
  await page.addInitScript(() => {
    const bits = '101' + '001100100100110111101010001101100010101111' + '01010'
      + '100010010010001110100111001011001101101100' + '101'
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      configurable: true,
      value: async () => {
        const frame = document.createElement('canvas')
        frame.width = 700
        frame.height = 420
        const ctx = frame.getContext('2d')!
        ctx.fillStyle = 'white'
        ctx.fillRect(0, 0, 700, 420)
        ctx.fillStyle = 'black'
        for (let index = 0; index < bits.length; index++) {
          if (bits[index] === '1') ctx.fillRect(110 + index * 5, 65, 5, 290)
        }
        const stream = frame.captureStream(10)
        const track = stream.getVideoTracks()[0]!
        const tick = () => {
          if (track.readyState === 'ended') {
            document.body.dataset.testCamera = 'released'
            return
          }
          ctx.fillRect(0, 0, 1, 1)
          requestAnimationFrame(tick)
        }
        tick()
        return stream
      },
    })
  })
  await page.goto(household.origin + '/shopping')
  await expect(page.getByRole('link', { name: /PAMA/ })).toBeVisible()
  await capture(page, 'shopping')
  await page.getByRole('link', { name: /PAMA/ }).click()
  await expect(page.locator('.aisle-group__bar').first()).toContainText('Aisle 1')
  await expect(page.locator('.shopping-row').first()).toHaveCSS('opacity', '1')
  await capture(page, 'aisles')
  await page.getByRole('button', { name: 'Scan product' }).click()
  await expect(page.getByRole('button', { name: 'Add 1', exact: true })).toBeVisible()
  await expect(page.locator('body')).toHaveAttribute('data-test-camera', 'released')
  expect((await read(request, household.origin)).items[0]?.quantity).toBe(1)
  await expect(page.locator('.scan-review img')).toHaveJSProperty('complete', true)
  await capture(page, 'scan')
  await page.getByRole('button', { name: 'Add 1', exact: true }).click()
  await expect(page.getByText(/\+1 saved/)).toContainText('2 left to buy')
  const bought = await read(request, household.origin)
  expect(bought.items[0]?.quantity).toBe(2)
  expect(bought.shopping[0]?.quantity).toBe(2)
  await capture(page, 'saved')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByText('Purchase undone.')).toBeVisible()
  expect(await read(request, household.origin)).toEqual(fixture())
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await page.getByRole('button', { name: 'All pages' }).click()
  await expect(page.getByRole('dialog').getByRole('link', { name: /Inventory/ })).toBeVisible()
})

test('stock: review low items, search, adjust and add through the shared list', async ({ household, page, request }) => {
  const { origin } = household
  await page.goto(origin + '/inventory')
  await expect(page.getByRole('button', { name: 'Review', exact: true })).toBeVisible()
  await capture(page, 'inventory')
  await page.getByRole('button', { name: /Check dates/ }).click()
  await expect(page.locator('.inventory-item')).toHaveCount(1)
  await expect(page.locator('.inventory-item')).toContainText('Greek yoghurt')
  await page.getByRole('button', { name: 'Review', exact: true }).click()
  await capture(page, 'restock')
  await page.getByRole('button', { name: 'Add 1 to list' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: /All items/ }).first().click()
  const search = page.getByRole('searchbox', { name: 'Search inventory' })
  await search.fill('penn')
  await expect(page.locator('.inventory-item')).toHaveCount(1)
  await page.getByRole('button', { name: 'Use one Penne' }).click()
  await expect.poll(async () => (await read(request, origin)).items[1]?.quantity).toBe(1)
  await search.clear()
  await expect(page.locator('.inventory-item')).toHaveCount(4)
  await page.locator('.inventory-page__actions').getByRole('link', { name: 'List' }).click()
  const input = page.getByLabel('Find or add an item')
  await input.fill('meadow milk')
  await page.getByRole('button', { name: /Add Whole milk to shopping/ }).click()
  await expect(input).toHaveValue('')
  await input.fill('Dry oats')
  await page.getByRole('button', { name: /Create .*Dry oats/ }).click()
  await expect(input).toHaveValue('')
  const state = await read(request, origin)
  expect(state.items).toHaveLength(5)
  expect(state.items[4]).toMatchObject({ name: 'Dry oats', quantity: 0 })
  expect(state.shopping.filter((line) => line.sourceItemId === 'y')).toHaveLength(1)
  expect(state.shopping.filter((line) => line.sourceItemId === 'm')).toMatchObject([{ quantity: 4 }])
})

test('cabinet: expiry, protected stock change and an explicit pharmacy-only reminder', async ({ household, page, request }) => {
  const { origin, pin } = household
  const login = await request.post(origin + '/api/parent-mode/unlock', { data: { pin } })
  const { token } = await login.json()
  for (const data of [
    { name: 'Saline spray', strengthOrForm: '100 ml spray', status: 'Low', storageLocation: 'Top shelf',
      manufacturerExpiryDate: dateFromToday(365), discardAfterDate: dateFromToday(-2), openedDate: dateFromToday(-30), reason: 'Private fixture' },
    { name: 'Saline spray', strengthOrForm: '30 ml spray', status: 'InStock', storageLocation: 'Travel bag' },
    { name: 'Fabric plasters', strengthOrForm: 'Assorted sizes', status: 'InStock', storageLocation: 'First aid box',
      manufacturerExpiryDate: dateFromToday(175) },
  ]) {
    const response = await request.post(origin + '/api/medicines', { headers: { 'X-Parent-Mode': token }, data })
    expect(response.ok()).toBe(true)
  }
  await page.goto(origin + '/medicine')
  await expect(page.getByText('Saline spray')).toHaveCount(0)
  await page.getByRole('button', { name: 'Unlock cabinet' }).click()
  await page.getByLabel('Parent PIN').fill(pin)
  await page.getByRole('button', { name: 'Unlock protected actions' }).click()
  const records = page.getByRole('list', { name: 'Medicine records' }).getByRole('listitem')
  await expect(records).toHaveCount(3)
  await capture(page, 'medicine')
  await page.getByRole('button', { name: /Review packs?/ }).click()
  await expect(records).toHaveCount(1)
  await expect(records).toContainText('Discard after')
  await records.getByRole('button').click()
  await expect(page.getByRole('button', { name: 'Add to pharmacy list' })).toBeVisible()
  await capture(page, 'medicine-detail')
  await page.getByRole('button', { name: 'Finished', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Finished', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Add to pharmacy list' }).click()
  expect((await read(request, origin)).shopping).toHaveLength(4)
  await page.getByRole('button', { name: 'Add reminder' }).click()
  await page.getByRole('link', { name: /On the pharmacy list/ }).click()
  await expect(page.locator('.shopping-row__name').first()).toContainText('Saline spray')
  await expect(page.locator('.shopping-row__name').filter({ hasText: 'Saline spray' })).toHaveCount(1)
  const data = await read(request, origin)
  expect(data.shopping[4]).toMatchObject({ name: 'Saline spray · 100 ml spray', createdAtGroupId: 'pharmacy' })
  expect(JSON.stringify(data)).not.toContain('Private fixture')
  await page.goto(origin + '/shopping/supermarket/pama')
  await expect(page.locator('.shopping-row__name').first()).toBeVisible()
  await expect(page.getByText(/Saline spray/)).toHaveCount(0)
})

async function enterBarcode(page: Page, origin: string, value = barcode) {
  await page.goto(origin + '/shopping/supermarket/pama')
  await page.getByRole('button', { name: 'Scan product' }).click()
  await expect(page.getByText('Camera unavailable')).toBeVisible()
  await page.getByRole('button', { name: 'Enter barcode instead' }).click()
  await page.getByLabel('Barcode number').fill(value)
  await page.getByRole('button', { name: 'Check the list' }).click()
}

test('manual EAN: buy one, reload and undo from the basket without a camera', async ({ household, page, request }) => {
  const { origin } = household
  await enterBarcode(page, origin)
  const add = page.getByRole('button', { name: 'Add 1', exact: true })
  await expect(add).toBeVisible()
  expect(await read(request, origin)).toEqual(fixture())
  await capture(page, 'manual-review')
  await add.click()
  await expect(page.getByText(/\+1 saved/)).toContainText('2 left to buy')
  const bought = await read(request, origin)
  expect(bought.items[0]?.quantity).toBe(2)
  expect(bought.shopping[0]?.quantity).toBe(2)
  await page.reload()
  await page.getByRole('tab', { name: /Basket/ }).click()
  await page.getByRole('button', { name: /Undo.*Whole milk/ }).click()
  await expect.poll(() => read(request, origin)).toEqual(fixture())
})

test('a concurrent purchase on the other phone invalidates an open review', async ({ household, page, request }) => {
  const { origin } = household
  await enterBarcode(page, origin)
  const add = page.getByRole('button', { name: 'Add 1', exact: true })
  await expect(add).toBeVisible()
  const envelope = await (await request.get(origin + shopping)).json()
  const data = fixture()
  data.items[0]!.quantity++
  data.shopping[0]!.quantity--
  const changed = await request.put(origin + shopping, { data: { expectedRevision: envelope.revision, data } })
  expect(changed.ok()).toBe(true)
  await add.click()
  await expect(page.getByText(/list or barcode changed/)).toBeVisible()
  const after = await (await request.get(origin + shopping)).json()
  expect(after.revision).toBe((await changed.json()).revision)
  expect(after.data).toEqual(data)
})

test('lost acknowledgement does not double-stock or show false success', async ({ household, page, request }) => {
  const { origin } = household
  await enterBarcode(page, origin)
  let attempts = 0
  await page.route(origin + shopping, async (route) => {
    if (route.request().method() !== 'PUT') return route.continue()
    attempts++
    const saved = await route.fetch()
    expect(saved.ok()).toBe(true)
    await route.abort()
  })
  await page.getByRole('button', { name: 'Add 1', exact: true }).click()
  await expect(page.getByText(/Could not confirm the save/)).toBeVisible()
  await expect(page.getByText(/\+1 saved/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Back to list' }).click()
  await page.getByRole('tab', { name: /Basket/ }).click()
  await expect(page.getByText('+1 in Inventory')).toBeVisible()
  const data = await read(request, origin)
  expect(data.shopping[0]!.quantity).toBe(2)
  expect(data.items[0]!.quantity).toBe(2)
  expect(attempts).toBe(1)
})

test('a new barcode can be recorded once without a camera or provider', async ({ household, page, request }) => {
  const { origin } = household
  await page.route(origin + '/api/inventory/barcodes/**', (route) =>
    route.fulfill({ json: { barcode: '12345678', status: 'notFound' } }))
  await enterBarcode(page, origin, '12345678')
  await page.getByPlaceholder('What is it?').fill('Pesto')
  await page.getByRole('dialog').getByLabel('Quantity', { exact: true }).fill('2')
  await page.getByRole('button', { name: 'Add and cross off' }).click()
  await expect(page.getByText(/\+2 saved/)).toBeVisible()
  const data = await read(request, origin)
  expect(data.items.filter((item) => item.barcode === '12345678')).toMatchObject([{ name: 'Pesto', quantity: 2 }])
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await page.reload()
  await page.getByRole('tab', { name: /Basket/ }).click()
  await expect(page.getByText('+2 in Inventory')).toBeVisible()
})

test('tap purchase leaves the remainder; finishing keeps stock and other errands', async ({ household, page, request }) => {
  const { origin } = household
  await page.goto(origin + '/shopping/supermarket/pama')
  await page.getByRole('button', { name: /Whole milk.*Cross off/ }).click()
  await page.getByLabel('Quantity of Whole milk bought').fill('1')
  await expect(page.locator('.buy-prompt__effect')).toContainText('2 left to buy')
  await page.getByRole('button', { name: 'Add 1 to basket' }).click()
  await page.getByRole('tab', { name: /Basket/ }).click()
  await expect(page.getByText('+1 in Inventory')).toBeVisible()
  await capture(page, 'basket')
  await page.getByRole('button', { name: 'Finish trip' }).click()
  await page.getByRole('button', { name: 'Clear receipts' }).click()
  await expect(page.getByRole('tab', { name: /To buy/ })).toHaveAttribute('aria-selected', 'true')
  const after = await read(request, origin)
  expect(after.items[0]!.quantity).toBe(2)
  expect(after.shopping[0]!.quantity).toBe(2)
  expect(after.shopping).toHaveLength(4)
  expect(after.shopping[3]!.name).toBe('Collect parcel')
})

test('custom walking order and moving a product between sections survive reload', async ({ household, page, request }) => {
  const { origin } = household
  const portrait = test.info().project.name === 'tablet'
  await page.setViewportSize(portrait ? { width: 820, height: 1180 } : { width: 320, height: 710 })
  const setup = {
    groups: [{
      id: 'supermarket', name: 'Supermarket', icon: 'ShoppingCart', enabled: true, order: 0,
      destinations: [{
        id: 'pama', name: 'PAMA', enabled: true, order: 0,
        aisles: [
          { id: 'my-produce', number: 1, name: 'Fruit', order: 2 },
          { id: 'my-pasta', number: 3, name: 'Pasta', order: 0 },
          { id: 'my-milk', number: 7, name: 'Chilled', order: 1 },
        ],
      }],
    }],
  }
  const created = await request.put(origin + '/api/household-data/shops', { data: { expectedRevision: null, data: setup } })
  expect(created.ok()).toBe(true)
  await page.goto(origin + '/shopping')
  await expect(page.getByRole('link', { name: /PAMA/ })).toBeVisible()
  await capture(page, 'custom-shops')
  await page.getByRole('link', { name: /PAMA/ }).click()
  const headings = page.locator('.aisle-group__bar')
  await expect(headings).toHaveText([/Pasta/, /Chilled/, /Fruit/])
  await capture(page, 'custom-order')
  await page.getByRole('button', { name: 'Options for Whole milk' }).click()
  const saved = page.waitForResponse((response) =>
    response.url() === origin + shopping && response.request().method() === 'PUT')
  await page.getByLabel('Aisle in PAMA').selectOption('my-pasta')
  expect((await saved).ok()).toBe(true)
  await page.reload()
  await expect(headings).toHaveText([/Pasta/, /Fruit/])
  await expect(page.locator('.aisle-group').first()).toContainText('Whole milk')
  await page.goto(origin + '/inventory')
  await expect(page.locator('.inventory-item')).toHaveCount(4)
  await capture(page, 'custom-stock')
})
