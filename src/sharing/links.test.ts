import { expect, it } from 'vitest'
import { calendarDraft, whatsappAppLink, expenseSummary, whatsappDraft } from './links'

it('converts Kolkata wall time to an appointment draft with a generic title', () => {
  const url = new URL(calendarDraft('Doctor appointment', '2027-01-01T00:15', '2027-01-01T01:15'))
  expect(url.searchParams.get('dates')).toBe('20261231T184500Z/20261231T194500Z')
  expect(url.searchParams.get('ctz')).toBe('Asia/Kolkata')
  expect(url.searchParams.get('text')).toBe('Doctor appointment')
  expect(() => calendarDraft('Medicine reminder', '2027-02-30T09:00', '2027-03-03T09:00')).toThrow()
  expect(() => calendarDraft('Medicine reminder', '2027-01-01T09:00', '2027-01-01T09:00')).toThrow()
})

it('generates a WhatsApp draft with anonymous share amounts', () => {
  const summary = expenseSummary(101, [51, 50])
  expect(summary).toBe('Expense split\nTotal: ₹1.01\nParticipant 1: ₹0.51\nParticipant 2: ₹0.50')
  expect(new URL(whatsappDraft(summary)).searchParams.get('text')).toBe(summary)
})

it('shares only the app home URL without the current path or parameters', () => {
  const draft = new URL(whatsappAppLink('https://example.test/patient?context=fixture#secret'))
  expect(draft.searchParams.get('text')).toBe('Open SevaSetu: https://example.test/')
})
