import { expect, test, type Page } from '@playwright/test'
import manifest from '../package.json' with { type: 'json' }

const { version } = manifest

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
  let readings: object[] = []
  let expenses: Record<string, unknown>[] = []
  let dose: { id: string; schedule_id: string; scheduled_at: string; status: string; claimed_by: string | null; notes: null } | undefined
  let betaTitle = 'Fixture record B'
  let betaArchivedAt: string | null = null
  let betaNote: string | null = 'Original fictional note'
  await page.route('http://127.0.0.1:55531/**', async route => {
    const url = new URL(route.request().url())
    seen.push(url)
    const headers = {
      'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (url.pathname === '/auth/v1/token') {
      const password = route.request().postDataJSON().password
      if (password !== 'fictional-password') return route.fulfill({ status: 400, headers, json: { error_code: 'invalid_credentials', msg: 'Invalid' } })
      return route.fulfill({ headers, json: { access_token: jwt, refresh_token: 'fictional-refresh-token', expires_in: 3600, user } })
    }
    if (url.pathname === '/auth/v1/signup') {
      expect(route.request().postDataJSON()).toMatchObject({ email: user.email, password: 'fictional-password' })
      return route.fulfill({ headers, json: { user } })
    }
    if (url.pathname === '/rest/v1/rpc/accept_caregiver_invitation') {
      expect(route.request().postDataJSON().p_token).toBe('00000000-0000-4000-8000-000000000088')
      return route.fulfill({ headers, status: 204 })
    }
    if (url.pathname === '/rest/v1/rpc/record_expense') {
      const { p_title, p_category, p_amount, p_paid_on, p_payer_name } = route.request().postDataJSON()
      expenses.push({ id: 'expense-fixture-' + expenses.length, title: p_title, category: p_category, amount_paise: p_amount,
        paid_on: p_paid_on, payer_name: p_payer_name, created_by: accountId, notes: null, event_id: null })
      return route.fulfill({ headers, status: 204 })
    }
    if (url.pathname === '/rest/v1/rpc/amend_expense') {
      const input = route.request().postDataJSON()
      expenses = expenses.map(item => item.id === input.p_expense ? { ...item, amount_paise: input.p_amount, paid_on: input.p_paid_on } : item)
      return route.fulfill({ headers, status: 204 })
    }
    if (url.pathname === '/rest/v1/rpc/void_expense') {
      const input = route.request().postDataJSON()
      expect(input.p_reason).toBe('Entered twice')
      expenses = expenses.filter(item => item.id !== input.p_expense)
      return route.fulfill({ headers, status: 204 })
    }
    if (url.pathname === '/rest/v1/rpc/give_dose' && dose) {
      expect(route.request().postDataJSON().p_id).toBe(dose.id)
      dose = { ...dose, status: 'given', claimed_by: accountId }
      return route.fulfill({ headers, status: 204 })
    }
    if (url.pathname === '/rest/v1/expenses') return route.fulfill({ headers, json: expenses })
    if (url.pathname === '/auth/v1/recover') {
      expect(route.request().postDataJSON().email).toBe(user.email)
      expect(new URL(url.searchParams.get('redirect_to')!).pathname).toBe('/reset-password')
      return route.fulfill({ headers, json: {} })
    }
    if (url.pathname === '/auth/v1/user') {
      if (route.request().method() === 'PUT') expect(route.request().postDataJSON().password).toBe('new-fictional-password')
      return route.fulfill({ headers, json: user })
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
    if (url.pathname === '/rest/v1/dose_occurrences') return route.fulfill({ headers, json: dose ? [dose] : [] })
    if (url.pathname === '/rest/v1/rpc/create_dose') {
      const input = route.request().postDataJSON()
      expect(input.p_schedule).toBe('1')
      dose = { id: 'dose-fixture', schedule_id: input.p_schedule, scheduled_at: input.p_time, status: 'pending', claimed_by: null, notes: null }
      return route.fulfill({ headers, json: dose.id })
    }
    if (url.pathname === '/rest/v1/rpc/claim_dose' && dose) {
      expect(route.request().postDataJSON().p_id).toBe(dose.id)
      dose = { ...dose, status: 'claimed', claimed_by: accountId }
      return route.fulfill({ headers, status: 204 })
    }
    if (url.pathname === '/rest/v1/rpc/finish_dose' && dose) {
      expect(route.request().postDataJSON()).toEqual({ p_id: dose.id, p_status: 'given', p_notes: null })
      dose = { ...dose, status: 'given' }
      return route.fulfill({ headers, status: 204 })
    }
    if (url.pathname === '/rest/v1/vitals') {
      if (route.request().method() === 'POST') {
        const rows = route.request().postDataJSON()
        expect(rows).toEqual([
          { patient_id: beta, measured_at: '2027-01-01T02:30:00.000Z', unit: 'mmHg', metric: 'Systolic blood pressure', value: 110 },
          { patient_id: beta, measured_at: '2027-01-01T02:30:00.000Z', unit: 'mmHg', metric: 'Diastolic blood pressure', value: 50 },
        ])
        readings = rows.map((row: object, index: number) => ({ ...row, id: 'vital-' + index, created_by: accountId }))
        return route.fulfill({ headers, status: 201, body: '' })
      }
      return route.fulfill({ headers, json: readings })
    }
    if (url.pathname === '/rest/v1/medical_records') {
      const isAlpha = url.searchParams.get('patient_id') === 'eq.' + alpha
      return route.fulfill({ headers, json: [{ id: '1', title: isAlpha ? 'Fixture record A' : betaTitle, record_type: 'Visit', record_date: '2027-01-01', notes: isAlpha ? 'Viewer fixture note' : betaNote, archived_at: isAlpha ? null : betaArchivedAt, created_by: accountId }] })
    }
    if (url.pathname === '/rest/v1/rpc/import_patient_transfer') {
      const input = route.request().postDataJSON()
      expect(input.p_patient).toBe(beta)
      expect(input.p_data.observations).toEqual([{ notes: 'Fictional reviewed note' }])
      return route.fulfill({ headers, json: true })
    }
    if (url.pathname === '/rest/v1/rpc/archive_care_item') {
      expect(route.request().postDataJSON()).toEqual({
        p_patient: beta, p_entity: 'medical_record', p_id: '1', p_reason: 'Fixture removal',
      })
      betaArchivedAt = '2027-01-01T03:00:00Z'
      return route.fulfill({ headers, status: 204 })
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
  await expect(page.getByText('Draft', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Records', exact: true }).click()
  await expect(page.getByText('Fixture record A')).toBeVisible()
  await expect(page.getByText('Add record')).toHaveCount(0)
  await page.getByText('Fixture record A').click()
  await expect(page.getByText('Viewer fixture note')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit note' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Edit saved text' })).toHaveCount(0)
  await expect(page.getByText('Remove record', { exact: true })).toHaveCount(0)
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
  await page.getByText('Remove record', { exact: true }).click()
  await page.getByLabel('Reason for archiving').fill('Fixture removal')
  await page.getByRole('button', { name: 'Move to archive' }).click()
  await expect(page.getByText('No matching records.')).toBeVisible()
  await page.getByText('Archived records (1)').click()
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

test('requests a reset and updates the password through a recovery-only session', async ({ page }) => {
  const seen = await fakeSupabase(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Forgot password?' }).click()
  await page.getByLabel('Email').fill(user.email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByRole('status')).toContainText('If an account exists')

  await page.goto('/reset-password#type=signup')
  await expect(page.getByRole('alert')).toContainText('invalid or expired')

  const fragment = new URLSearchParams({
    access_token: jwt, refresh_token: 'fictional-refresh-token', token_type: 'bearer', type: 'recovery', expires_in: '3600',
  })
  await page.goto('/')
  await page.goto('/reset-password#' + fragment)
  await page.getByLabel('New password', { exact: true }).fill('new-fictional-password')
  const confirmation = page.getByLabel('Confirm new password')
  await confirmation.fill('different-password')
  await page.getByRole('button', { name: 'Update password' }).click()
  await expect(page.getByRole('alert')).toContainText('do not match')
  await confirmation.fill('new-fictional-password')
  await page.getByRole('button', { name: 'Update password' }).click()
  await expect(page.getByRole('status')).toContainText('Password updated')
  expect(seen.some(url => url.pathname.startsWith('/rest/'))).toBe(false)
  expect(new URL(page.url()).hash).toBe('')
  await page.getByRole('link', { name: 'Back to sign-in' }).click()
  await expect(page.getByRole('heading', { name: 'Caregiver sign-in' })).toBeVisible()
})

test('saves a slash-formatted blood pressure as one pair and displays both values', async ({ page }) => {
  const seen = await fakeSupabase(page)
  await page.goto('/')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password').fill('fictional-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('combobox', { name: 'Patient', exact: true }).selectOption(beta)
  await page.getByRole('button', { name: 'Care', exact: true }).click()
  await page.getByRole('button', { name: 'Vitals and handover', exact: true }).click()
  await page.getByText('Log a vital', { exact: true }).click()
  const reading = page.getByLabel('Blood pressure (systolic/diastolic)')
  await reading.fill('110/')
  await page.getByLabel('Measured at (IST)').fill('2027-01-01T08:00')
  await page.getByRole('button', { name: 'Save vital' }).click()
  await expect(page.getByRole('alert')).toContainText('Enter both blood pressure numbers')
  await reading.fill('110/50')
  await page.getByRole('button', { name: 'Save vital' }).click()
  await expect(page.getByText('110/50 mmHg', { exact: false })).toBeVisible()
  expect(seen.some(url => url.pathname === '/rest/v1/vitals')).toBe(true)
})

test('registers with a user-chosen password and accepts a caregiver invitation after sign-in', async ({ page }) => {
  const seen = await fakeSupabase(page)
  await page.goto('/#invite=00000000-0000-4000-8000-000000000088')
  await page.getByRole('button', { name: 'Create caregiver account' }).click()
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password', { exact: true }).fill('fictional-password')
  await page.getByLabel('Confirm password').fill('fictional-password')
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('confirmation email')
  expect(new URL(page.url()).hash).toBe('')
  await page.getByRole('button', { name: 'Back to sign-in' }).click()
  await page.getByLabel('Password', { exact: true }).fill('fictional-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('button', { name: 'Accept invitation' }).click()
  await expect(page.getByRole('heading', { name: 'Caregiver invitation' })).toHaveCount(0)
  expect(seen.some(url => url.pathname.endsWith('/accept_caregiver_invitation'))).toBe(true)
})

test('records what an expense was for and previews itemized sharing', async ({ page }) => {
  await fakeSupabase(page)
  await page.goto('/')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password').fill('fictional-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('combobox', { name: 'Patient', exact: true }).selectOption(beta)
  await page.getByRole('button', { name: 'Expenses', exact: true }).click()
  await page.getByText('Add expense', { exact: true }).click()
  await page.getByLabel('What was it for?').fill('Fixture supplies')
  await page.getByLabel('Category').fill('Supplies')
  await page.getByLabel('Amount (₹)', { exact: true }).fill('₹1,500.50')
  await page.getByLabel('Payer', { exact: true }).fill('Private fixture payer')
  await page.getByRole('button', { name: 'Record expense' }).click()
  await expect(page.getByText('Fixture supplies', { exact: true })).toBeVisible()
  await page.getByText('Share itemized expense summary').click()
  await page.getByRole('checkbox', { name: 'Include expense descriptions' }).check()
  const url = new URL((await page.getByRole('link', { name: 'Open WhatsApp draft' }).getAttribute('href'))!)
  const summary = url.searchParams.get('text')
  expect(summary).toContain('Fixture supplies (Supplies)')
  expect(summary).toContain('Total: ₹1,500.50')
  expect(summary).not.toContain('Private fixture payer')
})

test('ticks a claimed medication dose as given from Home', async ({ page }) => {
  await fakeSupabase(page)
  await page.clock.setFixedTime(new Date('2027-01-01T03:00:00Z'))
  await page.goto('/')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password').fill('fictional-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('combobox', { name: 'Patient', exact: true }).selectOption(beta)
  await page.getByRole('button', { name: 'Prepare dose', exact: true }).click()
  await page.getByRole('button', { name: 'Claim dose', exact: true }).click()
  const given = page.getByRole('checkbox', { name: 'Dose given' })
  await given.click()
  await page.getByRole('button', { name: 'Yes, mark given' }).click()
  await expect(given).toBeChecked()
  await expect(given).toBeDisabled()
  await expect(page.getByText('Given', { exact: true })).toBeVisible()
})

test('ticks an unclaimed dose as given in one confirmed step', async ({ page }) => {
  await fakeSupabase(page)
  await page.clock.setFixedTime(new Date('2027-01-01T03:00:00Z'))
  await page.goto('/')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password').fill('fictional-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('combobox', { name: 'Patient', exact: true }).selectOption(beta)
  await page.getByRole('button', { name: 'Prepare dose', exact: true }).click()
  const given = page.getByRole('checkbox', { name: 'Dose given' })
  await given.click()
  await expect(page.getByText('as given?')).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(given).not.toBeChecked()
  await given.click()
  await page.getByRole('button', { name: 'Yes, mark given' }).click()
  await expect(given).toBeChecked()
  await expect(given).toBeDisabled()
})

test('changes the amount of an expense and removes another with a reason', async ({ page }) => {
  await fakeSupabase(page)
  await page.goto('/')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password').fill('fictional-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('combobox', { name: 'Patient', exact: true }).selectOption(beta)
  await page.getByRole('button', { name: 'Expenses', exact: true }).click()
  await page.getByText('Add expense', { exact: true }).click()
  for (const [title, amount] of [['Fixture supplies', '100'], ['Duplicate entry', '50']]) {
    await page.getByLabel('What was it for?').fill(title)
    await page.getByLabel('Category').fill('Supplies')
    await page.getByLabel('Amount (₹)', { exact: true }).first().fill(amount)
    await page.getByLabel('Payer', { exact: true }).first().fill('Fixture payer')
    await page.getByRole('button', { name: 'Record expense' }).click()
    await expect(page.getByText(title, { exact: true })).toBeVisible()
  }
  await expect(page.getByText('₹100.00', { exact: true })).toBeVisible()
  await page.getByText('Change amount or date').first().click()
  await page.getByLabel('Amount (₹)', { exact: true }).nth(1).fill('125.50')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('₹125.50', { exact: true })).toBeVisible()
  await page.locator('summary', { hasText: 'Remove expense' }).last().click()
  await page.getByLabel('Reason for removing').last().fill('Entered twice')
  await page.getByRole('button', { name: 'Remove expense' }).click()
  await expect(page.getByText('Duplicate entry', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Fixture supplies', { exact: true })).toBeVisible()
})

test('checks the deployed app build and reloads only when asked', async ({ page }) => {
  const currentBuild = process.env.DEPLOY_ID || process.env.COMMIT_REF || version
  let buildId = currentBuild
  await page.route('**/version.json?check=*', route => route.fulfill({ json: { version, buildId } }))
  await page.goto('/')
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('button', { name: 'Check for updates' }).click()
  await expect(page.getByRole('status')).toContainText('latest published build')
  buildId = 'fictional-new-deploy'
  await page.getByRole('button', { name: 'Check for updates' }).click()
  await expect(page.getByRole('status')).toContainText('A new build is available')
  const updateRequest = page.waitForRequest(request => request.isNavigationRequest() && request.url().includes('app-update='))
  await page.getByRole('button', { name: 'Reload to update' }).click()
  await updateRequest
  await expect(page.getByRole('heading', { name: 'Caregiver sign-in' })).toBeVisible()
  expect(new URL(page.url()).searchParams.has('app-update')).toBe(false)
})
