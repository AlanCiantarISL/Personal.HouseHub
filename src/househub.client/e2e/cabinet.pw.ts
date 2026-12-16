import type { Page } from '@playwright/test'
import { test, expect } from './household'

async function unlock(page: Page, pin: string) {
  await page.getByRole('button', { name: 'Unlock cabinet' }).click()
  await page.getByLabel('Parent PIN').fill(pin)
  await page.getByRole('button', { name: 'Unlock protected actions' }).click()
  await expect(page.getByRole('button', { name: 'Scan medicine' })).toBeVisible()
}

async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready)
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await expect.poll(() => page.getByRole('dialog').evaluateAll(nodes =>
    nodes.every(node => node.scrollWidth <= node.clientWidth && Array.from(node.querySelectorAll('.overlay-body'))
      .every(body => body.scrollWidth <= body.clientWidth)))).toBe(true)
  await page.screenshot({ path: test.info().outputPath(name + '.png'), animations: 'disabled' })
}

async function sampleImage(page: Page) {
  // Synthetic label. No camera, personal files or third-party product lookup.
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 192
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#e0f3eb'
    ctx.fillRect(0, 0, 192, 192)
    ctx.fillStyle = '#397e7c'
    ctx.fillRect(28, 41, 136, 110)
    ctx.fillStyle = '#ffdb99'
    ctx.fillRect(28, 41, 136, 31)
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 25px sans-serif'
    ctx.fillText('SAMPLE', 44, 107)
    ctx.fillRect(45, 122, 64, 5)
    return canvas.toDataURL()
  })
  return { name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from(data.split(',')[1]!, 'base64') }
}

test('cabinet: local scan fallback, add photo, private notes, edit, archive, restore and lock', async ({ household, page, request }) => {
  const { origin, pin } = household
  const outbound: string[] = []
  page.on('request', request => {
    if (request.url().includes('/api/inventory/barcodes/') || request.url().includes('/uploads/medicines/')) outbound.push(request.url())
  })
  await page.goto(origin + '/medicines')
  await expect(page.getByRole('button', { name: 'Unlock cabinet' })).toBeVisible()
  await capture(page, 'locked')
  await unlock(page, pin)
  await page.getByRole('button', { name: 'Scan medicine' }).click()
  await expect(page.getByText('Camera unavailable')).toBeVisible()
  await page.getByLabel('Barcode number').fill('0123456789012')
  await page.getByRole('button', { name: 'Find pack' }).click()
  await page.getByRole('button', { name: 'Add as a new pack' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Barcode', { exact: true })).toHaveValue('0123456789012')
  await dialog.getByLabel('Name on the pack').fill('Fabric plasters')
  await dialog.getByLabel('Strength or form').fill('Assorted sizes')
  await dialog.getByLabel('Kept in').fill('First aid box')
  const file = await sampleImage(page)
  await dialog.getByLabel('Choose pack photo').setInputFiles(file)
  await dialog.getByLabel('Pack expiry').fill('2031-12-20')
  await dialog.getByRole('button', { name: 'Low', exact: true }).click()
  await capture(page, 'editor')
  await dialog.getByText('Prescription & notes').click()
  await dialog.getByLabel('Reason').fill('Private fixture')
  await dialog.getByLabel('Choose prescription').setInputFiles(file)
  // A failure after the pack and its image were saved must not create another
  // record, lose the photo or overwrite a newer copy when the parent retries.
  await page.route('**/api/medicines/*/prescription', route =>
    route.fulfill({ status: 413, json: { detail: 'Test upload interrupted.' } }), { times: 1 })
  await dialog.getByRole('button', { name: 'Add medicine' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Record saved')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog.getByRole('img', { name: 'Pack photo' })).toHaveAttribute('src', /^blob:/)
  await expect(dialog.getByRole('button', { name: 'Low', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByText('Saved instructions & notes').click()
  await expect(dialog.getByText('Private fixture')).toBeVisible()
  await dialog.getByRole('button', { name: 'View prescription' }).click()
  await expect(dialog.getByRole('img', { name: 'Prescription' })).toHaveAttribute('src', /^blob:/)
  await dialog.getByRole('button', { name: 'Back to record' }).click()
  await dialog.getByRole('button', { name: 'Edit record' }).click()
  await dialog.getByLabel('Kept in').fill('Top shelf')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog.getByText('Top shelf')).toBeVisible()
  await dialog.getByRole('button', { name: 'Move to history' }).click()
  await page.getByRole('button', { name: 'Show history' }).click()
  await page.getByRole('button', { name: /Fabric plasters/ }).click()
  await dialog.getByRole('button', { name: 'Restore' }).click()
  await page.getByRole('button', { name: 'Show all medicines' }).click()
  await expect(page.getByRole('list', { name: 'Medicine records' }).getByRole('listitem')).toHaveCount(1)
  await page.getByRole('button', { name: /Fabric plasters/ }).click()
  await dialog.getByRole('button', { name: 'Lock now' }).click()
  await expect(page.getByRole('button', { name: 'Unlock cabinet' })).toBeVisible()
  await expect(page.getByText(/Fabric plasters|Private fixture/)).toHaveCount(0)
  await expect(page.locator('img[src^="blob:"]')).toHaveCount(0)
  expect(outbound.some(path => path.includes('/api/inventory/barcodes/'))).toBe(false)
  const photo = outbound.find(path => path.includes('/uploads/medicines/'))
  expect(photo).toBeTruthy()
  expect((await request.get(photo!)).status()).toBe(401)
})

test('cabinet: live second-device change, stale edit protection and expired-session privacy', async ({ household, page, request }) => {
  const { origin, pin } = household
  const login = await request.post(origin + '/api/parent-mode/unlock', { data: { pin } })
  const { token } = await login.json()
  const headers = { 'X-Parent-Mode': token }
  const created = await request.post(origin + '/api/medicines', { headers, data: { name: 'Sample pack', status: 'InStock' } })
  const item = await created.json()
  const low = await request.post(origin + '/api/medicines', { headers, data: { name: 'Private second pack', status: 'Low' } })
  expect(low.ok()).toBe(true)
  await page.goto(origin + '/')
  const tile = page.getByRole('navigation', { name: 'Household essentials' }).getByRole('link', { name: /Medicine/ })
  await expect(tile).toHaveAttribute('href', '/medicine?filter=review')
  await expect(page.getByText(/Sample pack|Private second pack/)).toHaveCount(0)
  await tile.click()
  await unlock(page, pin)
  await expect(page.getByRole('status').filter({ hasText: 'Needs review' })).toContainText('1')
  await expect(page.getByText('Sample pack')).toHaveCount(0)
  await expect(page.getByText('Private second pack')).toBeVisible()
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  const row = page.getByRole('button', { name: /Sample pack/ })
  await row.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Edit record' }).click()
  await dialog.getByLabel('Kept in').fill('Old drawer')
  const patch = await request.patch(origin + '/api/medicines/' + item.id + '/status', {
    headers: { ...headers, 'If-Match': '"' + item.updatedAtUtc + '"' }, data: { status: 'Low' },
  })
  expect(patch.ok()).toBe(true)
  await expect(row).toContainText('Low', { timeout: 10_000 })
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog.getByRole('alert')).toContainText('changed on another device')
  expect(await (await request.get(origin + '/api/medicines/' + item.id, { headers })).json())
    .toMatchObject({ status: 'Low', storageLocation: null })
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await dialog.getByRole('button', { name: 'Discard changes' }).click()
  await page.route('**/api/medicines/*/status', route => route.fulfill({ status: 401 }))
  await dialog.getByRole('button', { name: 'Finished', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Unlock cabinet' })).toBeVisible()
  await expect(page.getByText('Sample pack')).toHaveCount(0)
})
