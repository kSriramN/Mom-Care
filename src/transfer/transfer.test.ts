import { expect, it } from 'vitest'
import { readTransfer } from './transfer'

const base = { format: 'sevasetu-patient', version: 1 }

it('removes imported identity and verification fields', () => {
  const restored = readTransfer(JSON.stringify({
    ...base,
    medication_schedules: [{
      name: 'Fixture', dose: 'Fixture dose', route: 'Fixture route', schedule_type: 'fixed', times_local: ['08:00'],
      timezone: 'Asia/Kolkata', starts_on: '2027-01-01', verified_at: '2027-01-01', patient_id: 'fixture',
    }],
  }))
  expect(restored.medication_schedules[0]).not.toHaveProperty('verified_at')
  expect(restored.medication_schedules[0]).not.toHaveProperty('patient_id')
})

it('rejects unsupported versions and invalid dates before import', () => {
  expect(() => readTransfer(JSON.stringify({ ...base, version: 2 }))).toThrow(/version/)
  expect(() => readTransfer(JSON.stringify({ ...base, profile: { date_of_birth: '2027-02-31' } }))).toThrow(/date_of_birth/)
})
