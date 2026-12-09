import { describe, expect, it } from 'vitest'
import { formatPaise, parsePaise, parseRupees, parsePercentage, splitExpense } from './split'

describe('expense splitting', () => {
  it('allocates leftover paise in participant order for equal shares', () => {
    expect(splitExpense(6500000, 'equal', [0, 0, 0])).toEqual([2166667, 2166667, 2166666])
  })

  it('preserves the total and ranks fractional remainders for percentages', () => {
    expect(splitExpense(101, 'percentage', [5000, 3000, 2000])).toEqual([51, 30, 20])
    expect(splitExpense(7, 'percentage', [0, 10000])).toEqual([0, 7])
    expect(() => splitExpense(101, 'percentage', [5000, 4000])).toThrow(/100%/)
  })

  it('validates exact shares and invalid totals', () => {
    expect(splitExpense(101, 'custom', [50, 51])).toEqual([50, 51])
    expect(() => splitExpense(101, 'custom', [50, 50])).toThrow(/total/)
    expect(() => splitExpense(101, 'custom', [-1, 102])).toThrow(/nonnegative/)
    expect(() => splitExpense(0, 'equal', [0])).toThrow(/positive/)
    expect(() => splitExpense(1, 'equal', [])).toThrow(/participant/)
  })

  it('handles large supported values without floating point rounding', () => {
    expect(splitExpense(Number.MAX_SAFE_INTEGER, 'equal', [0, 0])).toEqual([4503599627370496, 4503599627370495])
    expect(formatPaise(Number.MAX_SAFE_INTEGER)).toContain('.91')
  })

  it('parses amounts exactly and rejects excess precision', () => {
    expect(parsePaise('12.3')).toBe(1230)
    expect(parsePaise('0.01')).toBe(1)
    expect(() => parsePaise('1.005')).toThrow()
    expect(() => parsePaise('90071992547410.00')).toThrow()
  })
})

it('accepts formatted rupee and percentage inputs without guessing invalid separators', () => {
  expect(parseRupees('₹ 1,23,456.70')).toBe(12345670)
  expect(parseRupees('12,345,678.90')).toBe(1234567890)
  expect(() => parseRupees('1,23')).toThrow()
  expect(parsePercentage('25.5%')).toBe(2550)
  expect(() => parsePercentage('₹25')).toThrow()
})
