import { devices, expect, test, type Browser, type Page } from '@playwright/test'

const PASSWORD = 'FilinvestDemo1'
const photo = { name: 'scene.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }

async function signIn(browser: Browser, username: string, options = {}, password = PASSWORD): Promise<Page> {
  const page = await (await browser.newContext(options)).newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('close', () => expect(errors).toEqual([]))
  await page.goto('/login')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('button', { name: 'Sign out' }).or(page.getByRole('button', { name: 'Menu' })).first()).toBeVisible()
  return page
}

async function fillReport(page: Page, place: string) {
  await page.getByLabel('Code name').selectOption({ label: 'Bravo' })
  await page.getByLabel('District').selectOption({ label: 'Festival Mall Perimeter' })
  await page.getByLabel('Category', { exact: false }).first().selectOption({ label: 'Theft / Pilferage' })
  await page.getByLabel('Description').fill('Motorcycle helmet taken from a parked unit.')
  await page.getByLabel('Landmark, gate or corner').fill(place)
  await page.getByLabel('Action taken').fill('Roving unit checked the area and took a statement.')
}

test('a report goes from the guard through verification to closure', async ({ browser }) => {
  const place = `Carpark gate ${Date.now()}`
  const { defaultBrowserType: _, ...phone } = devices['Pixel 7']
  const guard = await signIn(browser, 'guard', phone)
  await expect(guard.getByText('Severity')).toHaveCount(0)
  await fillReport(guard, place)
  // Guards neither pin, classify further nor edit their agency; ComCen completes the report.
  await expect(guard.locator('.leaflet-container')).toHaveCount(0)
  await expect(guard.getByLabel('Subcategory')).toHaveCount(0)
  await expect(guard.getByLabel('Agency')).toHaveValue('Mahugani Security Agency')
  await expect(guard.getByLabel('Agency')).not.toBeEditable()
  await guard.locator('input[type=file]').first().setInputFiles(photo)
  await guard.getByRole('button', { name: 'Submit to ComCen' }).click()
  await expect(guard.getByText('Report received by ComCen')).toBeVisible()
  const icn = (await guard.getByText(/^ICN-\d{4}-\d{4,}$/).textContent())!

  const comcen = await signIn(browser, 'comcen')
  await comcen.goto(`/queue?icn=${icn}`)
  await comcen.getByLabel('Remarks or question').fill('Which carpark level?')
  await comcen.getByRole('button', { name: 'Ask for clarification' }).click()
  await expect(comcen.getByText('Waiting for clarification: Which carpark level?')).toBeVisible()

  await guard.goto(`/database/${icn}`)
  await guard.getByRole('button', { name: 'Answer ComCen' }).click()
  await guard.getByLabel('Your answer').fill('Level 2, near the ramp.')
  await guard.getByRole('dialog').getByRole('button', { name: 'Answer ComCen' }).click()
  await expect(guard.getByText('Level 2, near the ramp.')).toBeVisible()

  await comcen.reload()
  await expect(comcen.getByRole('button', { name: 'Approve and escalate' })).toBeDisabled()
  await comcen.locator('.leaflet-container').click()
  await expect(comcen.getByText(/^Pin is in/)).toBeVisible()
  await comcen.getByLabel('Subcategory').selectOption('Theft from vehicle')
  await comcen.getByText('High', { exact: true }).click()
  await expect(comcen.getByText('Approval alerts')).toContainText('GM')
  await expect(comcen.getByRole('button', { name: 'Approve and escalate' })).toBeDisabled()
  await comcen.getByText('Yes', { exact: true }).click()
  await comcen.getByRole('button', { name: 'Approve and escalate' }).click()
  await expect(comcen.getByText(`${icn} verified and escalated`)).toBeVisible()

  const ssd = await signIn(browser, 'ssd')
  await ssd.goto('/inbox')
  await ssd.getByRole('listitem').filter({ hasText: icn }).getByRole('button', { name: 'Acknowledge' }).click()
  await expect(ssd.getByText(`${icn} acknowledged`)).toBeVisible()

  await ssd.goto(`/map?icn=${icn}`)
  await expect(ssd.locator('.incident-popup')).toContainText('Theft / Pilferage')
  await ssd.locator('.incident-popup').getByRole('button', { name: 'Mark as reviewed' }).click()
  await expect(ssd.locator('.incident-popup').getByRole('button', { name: 'Reviewed' })).toBeVisible()
  await ssd.getByLabel('Add a note').fill('CCTV copy requested.')
  await ssd.getByRole('button', { name: 'Add note' }).click()
  await expect(ssd.getByText('CCTV copy requested.')).toBeVisible()

  await ssd.goto(`/database/${icn}`)
  await expect(ssd.getByRole('heading', { name: /Theft from vehicle/ })).toBeVisible()
  await expect(ssd.getByText('SG R. Mendoza, Bravo')).toBeVisible()
  await ssd.getByRole('button', { name: 'Update status' }).click()
  const dialog = ssd.getByRole('dialog')
  await dialog.getByLabel('New status').selectOption('RESOLVED')
  await dialog.getByLabel('Notes').fill('Item recovered and returned.')
  await expect(dialog.getByRole('button', { name: 'Update status' })).toBeDisabled() // Evidence is mandatory.
  await dialog.locator('input[type=file]').first().setInputFiles(photo)
  await dialog.getByRole('button', { name: 'Update status' }).click()
  await expect(dialog).toHaveCount(0)
  await ssd.getByRole('button', { name: 'Close', exact: true }).click()
  await dialog.getByLabel('Closure basis').fill('Owner confirmed return.')
  await dialog.locator('input[type=file]').first().setInputFiles(photo)
  await dialog.getByRole('button', { name: 'Close record' }).click()
  await expect(ssd.getByRole('button', { name: 'Reopen' })).toBeVisible()

  await comcen.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await comcen.goto('/brief')
  await comcen.getByLabel('Date of the incidents').fill(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Manila' }).format())
  const row = comcen.getByRole('row').filter({ hasText: place })
  await expect(row.getByRole('cell').filter({ hasText: '✓' })).toHaveCount(2)
  await comcen.getByRole('button', { name: 'Copy for e-mail' }).click()
  await expect(comcen.getByText('Copied.')).toBeVisible()
  const copied = await comcen.evaluate(async () => (await (await navigator.clipboard.read())[0].getType('text/html')).text())
  expect(copied).toContain(place)
  expect(copied).toContain('Item recovered and returned.')
  expect(copied).toContain('src="data:image/jpeg')
  expect(copied).not.toContain('/api/')

  await ssd.goto('/admin')
  await expect(ssd).toHaveURL(/dashboard/)
  await expect(ssd.getByRole('link', { name: 'Administration' })).toHaveCount(0)
  await ssd.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await ssd.getByRole('button', { name: 'Management summary' }).click()
  await expect(ssd.getByRole('row').filter({ hasText: place })).toContainText('Item recovered and returned.')
  await ssd.getByRole('button', { name: 'Copy for e-mail' }).click()
  await expect(ssd.getByRole('button', { name: /^Copied/ })).toBeVisible()
  for (const page of [guard, comcen, ssd]) await page.close()
})

test('management without case access sees districts, not case details', async ({ browser }) => {
  const page = await signIn(browser, 'executive')
  await page.goto('/map')
  await expect(page.getByText('Exact locations are restricted.')).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Case' })).toHaveCount(0)
  await page.goto('/database')
  await expect(page).toHaveURL(/dashboard/)
  await page.getByRole('button', { name: 'Management summary' }).click()
  await expect(page.getByRole('dialog').getByRole('table')).toBeVisible()
  await expect(page.getByRole('dialog')).not.toContainText('SG ')
  await expect(page.getByRole('columnheader', { name: 'Brief Description' })).toHaveCount(0)
  await page.close()
})

test('ComCen files a hotline call from a point on the map', async ({ browser }) => {
  const page = await signIn(browser, 'comcen')
  await page.goto('/map')
  await expect(page.locator('.pin').first()).toBeVisible()
  await page.getByRole('button', { name: 'Report an incident at the map centre' }).click()
  await expect(page.getByLabel('The pin is approximate')).toBeChecked()
  await page.getByLabel('Caller name').fill('Facilities desk')
  await page.getByLabel('Duty guard name').fill('SG Test')
  await fillReport(page, 'Hotline test corner')
  await page.getByRole('button', { name: 'Submit to ComCen' }).click()
  await expect(page.getByText('Report received by ComCen')).toBeVisible()
  await page.close()
})

test('a new account must replace its temporary password', async ({ browser }) => {
  const name = `guard${Date.now()}`
  const admin = await signIn(browser, 'admin')
  await admin.getByRole('button', { name: 'New account' }).click()
  const dialog = admin.getByRole('dialog')
  await dialog.getByLabel('Username').fill(name)
  await dialog.getByLabel('Full name').fill('SG New Guard')
  await dialog.getByLabel('Temporary password').fill('Temporary-123')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toHaveCount(0)

  const guard = await signIn(browser, name, {}, 'Temporary-123')
  await guard.getByLabel('Current password').fill('Temporary-123')
  await guard.getByLabel('New password', { exact: false }).first().fill('Own-Password-456')
  await guard.getByLabel('Repeat new password').fill('Own-Password-456')
  await guard.getByRole('button', { name: 'Change password' }).click()
  await expect(guard.getByRole('heading', { name: 'Field incident report' })).toBeVisible()
  for (const page of [admin, guard]) await page.close()
})
