import { expect, it } from 'vitest'
import { diastolicMetric, groupVitalReadings, parseBloodPressure, systolicMetric } from './bloodPressure'

it('reads the two whole measurements without interpreting their clinical meaning', () => {
  expect(parseBloodPressure(' 110 / 50 ')).toEqual({ systolic: 110, diastolic: 50 })
  for (const invalid of ['110', '110/', '110/50/80', '110.5/50', '110/-50']) {
    expect(() => parseBloodPressure(invalid)).toThrow(/systolic\/diastolic/)
  }
})

it('keeps isolated or ambiguous legacy measurements visible', () => {
  const systolic = { id: 'a', metric: systolicMetric, value: 110, unit: 'mmHg', measured_at: '2027-01-01T00:00Z', created_by: 'fixture' }
  const diastolic = { ...systolic, id: 'b', metric: diastolicMetric, value: 50 }
  expect(groupVitalReadings([diastolic, systolic])).toEqual([[systolic, diastolic]])
  expect(groupVitalReadings([systolic])).toEqual([[systolic]])
  const ambiguous = { ...diastolic, id: 'c' }
  expect(groupVitalReadings([systolic, diastolic, ambiguous])).toEqual([[systolic], [diastolic], [ambiguous]])
})
