import { test, expect } from './household'

test.use({ serviceWorkers: 'allow' })

test('installed shell caches the application without household data', async ({ household, page }) => {
  await page.goto(household.origin)
  test.skip(!await page.evaluate(() => 'serviceWorker' in navigator && 'caches' in window),
    'The host browser has no service worker implementation.')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload()
  await expect(page.getByText('List clear')).toBeVisible()
  await expect(page.getByText('Set up cabinet')).toBeVisible()
  const result = await page.evaluate(async () => {
    const manifest = await (await fetch('/manifest.webmanifest')).json()
    const images = await Promise.all(manifest.icons.map(async (entry: { src: string }) => {
      const response = await fetch(entry.src)
      return response.ok && response.headers.get('content-type')?.startsWith('image/')
    }))
    await fetch('/api/medicines/summary')
    await fetch('/api/household-data/inventory')
    const names = (await caches.keys()).filter(key => key.startsWith('househub-shell-'))
    const urls = await Promise.all(names.map(async name => (await (await caches.open(name)).keys()).map(req => new URL(req.url).pathname)))
    return { images, shell: urls.flat(), controlled: Boolean(navigator.serviceWorker.controller) }
  })
  expect(result.controlled).toBe(true)
  expect(result.images.every(Boolean)).toBe(true)
  expect(result.shell).toContain('/')
  expect(result.shell.some(url => url.startsWith('/api/') || url.startsWith('/uploads/'))).toBe(false)
})
