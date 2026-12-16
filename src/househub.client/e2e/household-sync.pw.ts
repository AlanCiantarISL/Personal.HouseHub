import { expect, test } from './household'

const lists = '/api/household-data/lists'
const hints = '/api/household-sync'
const initial = [{ id: 'to-do', name: 'Weekend', tasks: [] }]

test.beforeEach(async ({ request, household }) => {
  const put = await request.put(household.origin + lists, {
    data: { data: initial, expectedRevision: null },
  })
  expect(put.ok()).toBe(true)
})

test('phone and tablet exchange an edit and completion without refresh', async ({ household, page, browser }) => {
  const other = await browser.newContext({
    viewport: page.viewportSize()!.width < 700 ? { width: 1024, height: 768 } : { width: 393, height: 852 },
    isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block',
  })
  try {
    await other.route('**/*', (route) =>
      new URL(route.request().url()).origin === household.origin ? route.continue() : route.abort())
    const second = await other.newPage()
    await Promise.all([page, second].map(async (device) => {
      await device.goto(household.origin + '/lists')
      await expect(device.getByLabel('New task for Weekend')).toBeVisible()
    }))

    const task = 'Pack the picnic blanket'
    await page.getByLabel('New task for Weekend').fill(task)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(second.getByRole('checkbox', { name: task })).toBeVisible({ timeout: 7_000 })
    await second.getByRole('checkbox', { name: task }).check()
    await expect(page.getByRole('checkbox', { name: task })).toBeChecked({ timeout: 7_000 })
  } finally {
    await other.close()
  }
})

test('a disconnected device visibly catches up without resending its old list', async ({ household, page, request }) => {
  let unavailable = false
  let polls = 0
  let downloads = 0
  await page.route('**' + hints, (route) => {
    polls++
    return unavailable ? route.abort('failed') : route.continue()
  })
  page.on('request', (req) => {
    if (req.url().endsWith(lists) && req.method() === 'GET') downloads++
  })
  await page.goto(household.origin + '/lists')
  await expect(page.getByLabel('New task for Weekend')).toBeVisible()
  await expect.poll(() => polls).toBeGreaterThanOrEqual(2)
  const idle = downloads
  const prior = polls
  await expect.poll(() => polls).toBeGreaterThan(prior)
  expect(downloads).toEqual(idle)
  unavailable = true
  const alert = page.getByRole('alert').filter({ hasText: /offline/i })
  await expect(alert).toBeVisible({ timeout: 7_000 })
  const put = await request.put(household.origin + lists, {
    data: { expectedRevision: 1, data: [{ ...initial[0], tasks: [{ id: 't', text: 'Find the kite', completed: false }] }] },
  })
  expect(put.ok()).toBe(true)
  unavailable = false
  await alert.getByRole('button', { name: /retry/i }).click()
  await expect(alert).not.toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Find the kite' })).toBeVisible()
  expect((await (await request.get(household.origin + lists)).json()).revision).toBe(2)
})

test('a background tab stops polling and catches up on foreground', async ({ household, page, request }) => {
  let polls = 0
  page.on('request', (req) => { if (req.url().endsWith(hints)) polls++ })
  await page.clock.install()
  await page.goto(household.origin + '/lists')
  await expect(page.getByLabel('New task for Weekend')).toBeVisible()
  await expect.poll(() => polls).toBeGreaterThan(0)
  const visibility = (value: 'hidden' | 'visible') => page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: state })
    document.dispatchEvent(new Event('visibilitychange'))
  }, value)
  await visibility('hidden')
  const asleep = polls
  const put = await request.put(household.origin + lists, {
    data: { expectedRevision: 1, data: [{ ...initial[0], tasks: [{ id: 'm', text: 'Fill the flask', completed: false }] }] },
  })
  expect(put.ok()).toBe(true)
  await page.clock.runFor(15_000)
  expect(polls).toBe(asleep)
  await visibility('visible')
  await expect(page.getByRole('checkbox', { name: 'Fill the flask' })).toBeVisible()
})
