import { expect, it } from 'vitest'
import { periodForInstant, periodForLocalTime } from './dayPeriods'

it('changes period at noon and 17:00 in India', () => {
  expect(periodForLocalTime('11:59')).toBe('Morning')
  expect(periodForLocalTime('12:00:00')).toBe('Lunch')
  expect(periodForLocalTime('16:59')).toBe('Lunch')
  expect(periodForLocalTime('17:00:00')).toBe('Dinner')
  expect(periodForInstant(new Date('2027-01-01T06:30:00Z'))).toBe('Lunch')
  expect(periodForInstant(new Date('2027-01-01T11:30:00Z'))).toBe('Dinner')
  expect(periodForInstant(new Date('2027-01-01T18:30:00Z'))).toBe('Morning')
})
