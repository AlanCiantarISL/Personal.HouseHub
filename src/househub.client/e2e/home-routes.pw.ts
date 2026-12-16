import { test, expect } from './household'

test('all pages stay reachable from the family menu at touch sizes', async ({ household, page }) => {
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', err => errors.push(err.message))
  await page.goto(household.origin)
  const menu = page.getByRole('button', { name: 'All pages' })
  const panel = page.getByRole('dialog', { name: 'All pages' })
  await menu.click()
  const destinations = await panel.getByRole('link').evaluateAll(nodes =>
    nodes.map(node => ({ label: node.textContent!.trim(), href: node.getAttribute('href')! })))
  expect(destinations.length).toBeGreaterThanOrEqual(17)
  const overflows: string[] = []
  for (const [index, { label, href }] of destinations.entries()) {
    if (index) await menu.click()
    await expect(panel).toBeVisible()
    await panel.getByRole('link', { name: label, exact: true }).click()
    await expect(panel).not.toBeVisible()
    await expect(page).toHaveURL(household.origin + href)
    if (href !== '/') await expect(page).toHaveTitle(new RegExp('^' + label + ' \\| '))
    const pageBody = page.getByRole('main').locator(':scope > div:first-child')
    await expect(pageBody.locator('[aria-busy=true]')).toHaveCount(0)
    await expect(pageBody).not.toHaveText('')
    await page.evaluate(() => document.fonts.ready)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    if (overflow > 1) overflows.push(label + ' (' + overflow + 'px)')
    if (process.env.HOUSEHUB_CAPTURE === '1' && ['/calendar', '/upkeep', '/lists', '/inventory', '/shopping', '/medicine', '/'].includes(href)) {
      await expect(pageBody.locator('.skeleton')).toHaveCount(0)
      await page.screenshot({path:test.info().outputPath(label.toLowerCase() + '.png'), animations:'disabled'})
    }
  }
  expect(errors).toEqual([])
  expect(overflows).toEqual([])
})

test('list drafts survive a failed save and stale task edits cannot overwrite another device', async ({ household, page, request }) => {
  const url = household.origin + '/api/household-data/lists'
  await page.goto(household.origin + '/lists')
  await page.getByRole('button', { name: 'New list' }).click()
  await page.getByLabel('List name').fill('Weekend')
  await page.getByRole('button', { name: 'Save list' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const task = 'Pack picnic'
  const field = page.getByLabel('New task for Weekend')
  await field.fill(task)
  let interrupted = false
  await page.route(url, route => {
    if (route.request().method() === 'PUT' && !interrupted) {
      interrupted = true
      return route.abort('failed')
    }
    return route.continue()
  })
  const add = page.getByRole('button', { name: 'Add', exact: true })
  await add.click()
  await expect(page.getByRole('alert')).toContainText('Save not confirmed')
  await expect(field).toHaveValue(task)
  await add.click()
  await expect(field).toHaveValue('')
  await page.getByRole('button', { name: 'Edit ' + task }).click()
  const remote = await (await request.get(url)).json()
  remote.data[0].tasks[0].text = 'Pack kite'
  const update = await request.put(url, { data: { expectedRevision: remote.revision, data: remote.data } })
  expect(update.ok()).toBe(true)
  await page.getByLabel('Task', { exact: true }).fill('Overwriting the kite')
  await page.getByRole('button', { name: 'Save task' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('another device')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('checkbox', { name: 'Pack kite' })).toBeVisible()
  expect((await (await request.get(url)).json()).data[0].tasks).toMatchObject([{ text: 'Pack kite' }])
})

test('upkeep opens after unlock, shows a confirmed completion and refuses a stale delete', async ({ household, page, request }) => {
  const url = household.origin + '/api/household-data/upkeep'
  await page.goto(household.origin + '/upkeep')
  await page.getByRole('button', { name: 'Add task', exact: true }).click()
  await page.getByLabel('Parent PIN').fill(household.pin)
  await page.getByRole('button', { name: 'Unlock protected actions' }).click()
  await page.getByLabel('Task name').fill('Check filter')
  await page.getByLabel('Last completed').fill('2025-03-16')
  await page.getByRole('button', { name: 'Save schedule' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const done = page.getByRole('button', { name: 'Mark done today' })
  await done.click()
  await expect(page.getByRole('button', { name: 'Done today' })).toBeDisabled()
  await page.getByRole('button', { name: 'Edit Check filter' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  const remote = await (await request.get(url)).json()
  expect(remote.data[0].lastCompleted).not.toContain('2025-03-16')
  remote.data[0].name = 'Check both filters'
  expect((await request.put(url, { data: { expectedRevision: remote.revision, data: remote.data } })).ok()).toBe(true)
  await page.getByRole('button', { name: 'Remove reminder' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('another device')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Close drawer' }).click()
  await expect(page.getByText('Check both filters', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Done today' })).toBeDisabled()
})

test('chores: adding after unlock and ticking a shared assignment survive a refresh', async ({ household, page }) => {
  await page.goto(household.origin + '/chores')
  await page.getByRole('button', { name: 'Assign chore', exact: true }).click()
  await page.getByLabel('Parent PIN').fill(household.pin)
  await page.getByRole('button', { name: 'Unlock protected actions' }).click()
  const drawer = page.getByRole('dialog', { name: 'Assign a chore' })
  await drawer.getByPlaceholder('What needs doing?').fill('Water the basil')
  await drawer.getByRole('button', { name: 'Assign chore' }).click()
  await expect(drawer).toHaveCount(0)
  await page.getByRole('button', { name: 'Complete Water the basil' }).click()
  await expect(page.getByText('Chore completed.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Mark incomplete Water the basil' })).toBeVisible()
})

test('a reopened menu stays open as a slow page loads and closes on browser Back', async ({ household, page }) => {
  await page.goto(household.origin)
  const menu = page.getByRole('button', { name: 'All pages' })
  const panel = page.getByRole('dialog', { name: 'All pages' })
  let release!: () => void
  const waiting = new Promise<void>(resolve => { release = resolve })
  let loading = false
  await page.route(household.origin + '/assets/CalendarPage-*.js', async route => {
    loading = true
    await waiting
    await route.continue()
  })

  try {
    await menu.click()
    await panel.getByRole('link', { name: 'Calendar' }).click()
    await expect(page).toHaveURL(household.origin + '/calendar')
    await expect.poll(() => loading).toBe(true)
    await expect(panel).not.toBeVisible()
    await menu.tap()
    await expect(panel).toBeVisible()
  } finally {
    release()
  }
  await expect(page).toHaveTitle(/^Calendar \| /)
  await expect(panel).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(household.origin + '/')
  await expect(panel).not.toBeVisible()
})
