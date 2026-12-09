import type { Tables } from '../care/care'
import { formatPaise } from './split'

export function expenseReport(expenses: Tables['expenses'][], includeDescriptions: boolean, balances: string[] = []): string {
  let total = 0n
  const lines = expenses.map(expense => {
    if (!Number.isSafeInteger(expense.amount_paise)) throw new Error('One amount is too large for an accurate report.')
    total += BigInt(expense.amount_paise)
    const category = expense.category.replace(/\s+/g, ' ').trim()
    const description = expense.title.replace(/\s+/g, ' ').trim()
    const item = includeDescriptions ? `${description} (${category})` : category
    return `• ${expense.paid_on} · ${item} · ${formatPaise(expense.amount_paise)}`
  })
  return ['Expense summary', ...lines, '', `Total: ${formatPaise(total)}`,
    ...(balances.length ? ['', 'Outstanding balances', ...balances] : [])].join('\n')
}
