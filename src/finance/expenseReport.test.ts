import { expect, it } from 'vitest'
import { expenseReport } from './expenseReport'

it('itemizes expense categories and optional descriptions while omitting private notes and payer names', () => {
  const row = { id: 'fixture', created_by: 'fixture', event_id: null, title: 'Fixture supplies', category: 'Supplies',
    amount_paise: 12050, paid_on: '2027-01-01', notes: 'Private fixture note', payer_name: 'Private fixture payer' }
  const summary = expenseReport([row, { ...row, amount_paise: 100 }], false, ['Participant 1: Settled'])
  expect(summary).toContain('Supplies · ₹120.50')
  expect(summary).toContain('Total: ₹121.50')
  expect(summary).toContain('Participant 1: Settled')
  expect(summary).not.toContain('Fixture supplies')
  const described = expenseReport([row], true)
  expect(described).toContain('Fixture supplies (Supplies)')
  expect(described).not.toContain('Private fixture')
})
