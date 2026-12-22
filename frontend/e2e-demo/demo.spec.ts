import { expect, test, type Page } from '@playwright/test'

const photo = { name: 'scene.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }

async function enter(page: Page, name: string) {
  const out = page.getByRole('button', { name: 'Sign out' })
  if (await out.isVisible()) await out.click()
  await page.getByRole('button', { name }).click()
  await expect(out).toBeVisible()
}
/** Leaves the page by its own links, as a visitor would. */
const go = (page: Page, link: string) => page.getByRole('navigation').getByRole('link', { name: link }).click()

test('the whole workflow runs in the browser without any server call', async ({ page }) => {
  const errors: string[] = []
  const outside: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => { if (r.url().includes('/api/') || !/^(http:\/\/localhost:4173|blob:|data:)/.test(r.url())) outside.push(r.url()) })

  await page.goto('./')
  await enter(page, 'SG R. Mendoza')
  await page.getByLabel('Code name').selectOption({ label: 'Bravo' })
  await page.getByLabel('District').selectOption({ label: 'Festival Mall Perimeter' })
  await page.getByLabel('Category').first().selectOption({ label: 'Theft / Pilferage' })
  await page.getByLabel('Description').fill('Helmet taken from a parked unit.')
  await expect(page.locator('.leaflet-container')).toHaveCount(0)
  await page.getByLabel('Landmark, gate or corner').fill('Carpark gate 9')
  await page.getByLabel('Action taken').fill('Took a statement.')
  await page.locator('input[type=file]').first().setInputFiles(photo)
  await page.getByRole('button', { name: 'Submit to ComCen' }).click()
  const icn = (await page.getByText(/^ICN-\d{4}-\d{4}$/).textContent())!

  await enter(page, 'ComCen Operator 1')
  await page.getByRole('button', { name: new RegExp(icn) }).click()
  await page.locator('.leaflet-container').click()
  await page.getByLabel('Subcategory').selectOption('Shoplifting')
  await page.getByText('High', { exact: true }).click()
  await page.getByText('Yes', { exact: true }).click()
  await page.getByRole('button', { name: 'Approve and escalate' }).click()
  await expect(page.getByText(`${icn} verified and escalated`)).toBeVisible()

  await enter(page, 'FAI-SSD Supervisor')
  await go(page, 'Alerts')
  await page.getByRole('listitem').filter({ hasText: icn }).getByRole('button', { name: 'Acknowledge' }).click()
  await page.goto(`./map?icn=${icn}`) // A deep link, and a reload that must keep the data.
  await page.locator('.incident-popup').getByRole('button', { name: 'Mark as reviewed' }).click()
  await expect(page.getByRole('tabpanel').getByAltText('scene.png')).toBeVisible()
  await page.getByRole('link', { name: 'Open full record' }).click()
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Update status' }).click()
  await dialog.getByLabel('Notes').fill('Returned to owner.')
  await dialog.locator('input[type=file]').first().setInputFiles(photo)
  await dialog.getByRole('button', { name: 'Update status' }).click()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await dialog.getByLabel('Closure basis').fill('Owner confirmed.')
  await dialog.locator('input[type=file]').first().setInputFiles(photo)
  await dialog.getByRole('button', { name: 'Close record' }).click()
  await expect(page.getByRole('button', { name: 'Reopen' })).toBeVisible()

  await enter(page, 'ComCen Operator 1')
  await go(page, 'Daily brief')
  await page.getByLabel('Date of the incidents').fill(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Manila' }).format())
  const row = page.getByRole('row').filter({ hasText: 'Carpark gate 9' })
  await expect(row).toContainText('THEFT / PILFERAGE')
  await expect(row).toContainText('Returned to owner.')
  await expect(row.getByRole('img')).toHaveCount(3)

  await enter(page, 'Executive Viewer')
  await expect(page.getByText('Verified incidents')).toBeVisible()
  await go(page, 'Incident map')
  await expect(page.getByText('Exact locations are restricted.')).toBeVisible()
  await enter(page, 'IT Administrator')
  await go(page, 'Access log')
  await expect(page.getByRole('cell', { name: icn }).first()).toBeVisible()
  expect(errors).toEqual([])
  expect(outside).toEqual([])
})
