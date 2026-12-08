import { expect, test, type Page } from '@playwright/test'

const accountId = '00000000-0000-4000-8000-000000000001'
const alpha = '00000000-0000-4000-8000-000000000010'
const beta = '00000000-0000-4000-8000-000000000020'
const user = { id: accountId, email: 'caregiver@example.test', aud: 'authenticated', role: 'authenticated' }
const jwt = [
  Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'),
  Buffer.from(JSON.stringify({ sub: accountId, exp: 4102444800 })).toString('base64url'),
  'fixture',
].join('.')

async function fakeSupabase(page: Page) {
  const seen: URL[] = []
  let betaTitle = 'Fixture record B'
  let betaNote: string | null = 'Original fictional note'
  await page.route('http://127.0.0.1:55531/**', async route => {
    const url = new URL(route.request().url())
    seen.push(url)
    const headers = {
      'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (url.pathname === '/auth/v1/token') {
      const password = route.request().postDataJSON().password
      if (password !== 'fictional-password') return route.fulfill({ status: 400, headers, json: { error_code: 'invalid_credentials', msg: 'Invalid' } })
      return route.fulfill({ headers, json: { access_token: jwt, refresh_token: 'fictional-refresh-token', expires_in: 3600, user } })
    }
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers })
    if (url.pathname === '/rest/v1/patients') return route.fulfill({ headers, json: [
      { id: alpha, name: 'Fictional Patient A', patient_members: [{ user_id: accountId, role: 'viewer', finance_access: false }] },
      { id: beta, name: 'Fictional Patient B', patient_members: [{ user_id: accountId, role: 'owner', finance_access: true }] },
    ] })
    if (url.pathname === '/rest/v1/medication_schedules') return route.fulfill({ headers, json: [
      { id: '1', name: 'Morning fixture medicine', dose: 'Fixture dose', route: 'Fixture route', schedule_type: 'fixed',
        times_local: ['08:00:00'], timezone: 'Asia/Kolkata', starts_on: '2027-01-01', verified_at: '2027-01-01T00:00:00Z' },
      { id: '2', name: 'Lunch fixture medicine', dose: 'Fixture dose', route: 'Fixture route', schedule_type: 'fixed',
        times_local: ['14:00:00'], timezone: 'Asia/Kolkata', starts_on: '2027-01-01', verified_at: null },
    ] })
    if (url.pathname === '/rest/v1/medical_records') {
      const isAlpha = url.searchParams.get('patient_id') === 'eq.' + alpha
      return route.fulfill({ headers, json: [{ id: '1', title: isAlpha ? 'Fixture record A' : betaTitle, record_type: 'Visit', record_date: '2027-01-01', notes: isAlpha ? 'Viewer fixture note' : betaNote, created_by: accountId }] })
    }
    if (url.pathname === '/rest/v1/rpc/import_patient_transfer') {
      const input = route.request().postDataJSON()
      expect(input.p_patient).toBe(beta)
      expect(input.p_data.observations).toEqual([{ notes: 'Fictional reviewed note' }])
      return route.fulfill({ headers, json: true })
    }
    if (url.pathname === '/rest/v1/rpc/correct_saved_text') {
      const input = route.request().postDataJSON()
      expect(input.p_patient).toBe(beta)
      expect(input.p_entity).toBe('medical_records')
      expect(input.p_expected).toEqual({ title: betaTitle, record_type: 'Visit' })
      betaTitle = input.p_values.title
      return route.fulfill({ headers, status: 204 })
    }
    if (url.pathname === '/rest/v1/rpc/correct_care_note') {
      const input = route.request().postDataJSON()
      expect(input.p_patient).toBe(beta)
      expect(input.p_entity).toBe('medical_records')
      expect(input.p_expected).toBe(betaNote)
      betaNote = input.p_note
      return route.fulfill({ headers, status: 204 })
    }
    return route.fulfill({ headers, json: [] })
  })
  return seen
}

test('signs in, scopes patient data, hides viewer edits and clears records on sign-out', async ({ page }) => {
  const seen = await fakeSupabase(page)
  await page.clock.setFixedTime(new Date('2027-01-01T03:00:00Z'))
  await page.goto('/')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password').fill('incorrect')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert')).toContainText('Sign-in failed')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password').fill('fictional-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('combobox', { name: 'Patient', exact: true })).toHaveValue(alpha)
  await expect(page.getByRole('button', { name: 'Morning', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Morning fixture medicine', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Lunch', exact: true }).click()
  await expect(page.getByText('Morning fixture medicine', { exact: false })).toHaveCount(0)
  await expect(page.getByText('Lunch fixture medicine', { exact: false })).toBeVisible()
  await expect(page.getByText('Unverified', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Records', exact: true }).click()
  await expect(page.getByText('Fixture record A')).toBeVisible()
  await expect(page.getByText('Add record')).toHaveCount(0)
  await page.getByText('Fixture record A').click()
  await expect(page.getByText('Viewer fixture note')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit note' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Edit saved text' })).toHaveCount(0)
  expect(seen.some(url => url.pathname === '/rest/v1/expenses')).toBe(false)
  await page.getByRole('combobox', { name: 'Patient', exact: true }).selectOption(beta)
  await expect(page.getByText('Fixture record B')).toBeVisible()
  await expect(page.getByText('Fixture record A')).toHaveCount(0)
  await expect(page.getByText('Add record')).toBeVisible()
  await page.getByText('Fixture record B').click()
  await page.getByRole('button', { name: 'Edit note' }).click()
  await page.getByRole('textbox', { name: 'Note', exact: true }).fill('Corrected fictional note')
  await page.getByRole('button', { name: 'Save note changes' }).click()
  await expect(page.getByText('Corrected fictional note')).toBeVisible()
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Remove note' }).click()
  await expect(page.getByText('Corrected fictional note')).toHaveCount(0)
  await expect(page.getByText('Fixture record B')).toBeVisible()
  await page.getByRole('button', { name: 'Edit saved text' }).click()
  await page.getByRole('textbox', { name: 'Record title' }).fill('Amended record title')
  await page.getByRole('button', { name: 'Save text changes' }).click()
  await expect(page.getByText('Amended record title')).toBeVisible()
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await expect(page.getByText(/SevaSetu v\d+\.\d+\.\d+/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Share app link on WhatsApp' })).toHaveAttribute('href', /https:\/\/wa\.me\//)
  await page.getByLabel('SevaSetu JSON file').setInputFiles({
    name: 'sample.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      format: 'sevasetu-patient', version: 1, observations: [{ notes: 'Fictional reviewed note' }],
    })),
  })
  await expect(page.getByText('Handover notes (1)')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Import reviewed data' })).toBeDisabled()
  await page.getByRole('checkbox', { name: 'I checked the patient and reviewed the import' }).check()
  await page.getByRole('button', { name: 'Import reviewed data' }).click()
  await expect(page.getByText('Import completed.')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download patient export' }).click()
  expect((await download).suggestedFilename()).toBe('sevasetu-patient.json')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Caregiver sign-in' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Patient', exact: true })).toHaveCount(0)
})

test('fits a mobile viewport, persists theme and previews an anonymous split', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Use dark mode' }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Use light mode' })).toBeVisible()
  await page.getByRole('button', { name: 'Expenses', exact: true }).click()
  await page.getByLabel('Expense total').fill('65000')
  await page.getByRole('button', { name: 'Calculate shares' }).click()
  await expect(page.getByText('₹21,666.67', { exact: true })).toHaveCount(2)
  await page.getByText('Preview WhatsApp message').click()
  await expect(page.getByRole('link', { name: 'Open WhatsApp draft' })).toHaveAttribute('href', /https:\/\/wa\.me\//)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})
