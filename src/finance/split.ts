export type SplitMethod = 'equal' | 'percentage' | 'custom'

export function parsePaise(input: string): number {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim())
  if (!match) throw new Error('Enter a nonnegative amount with up to two decimal places.')
  const paise = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  if (!Number.isSafeInteger(paise)) throw new Error('The amount is too large.')
  return paise
}

export function parseRupees(input: string): number {
  const value = input.trim().replace(/^₹\s*/, '')
  if (value.includes(',') &&
    !/^(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/.test(value)) {
    throw new Error('Enter a rupee amount such as 1500.50 or ₹1,500.50.')
  }
  return parsePaise(value.replaceAll(',', ''))
}

export function parsePercentage(input: string): number {
  return parsePaise(input.trim().replace(/%$/, ''))
}

export function splitExpense(total: number, method: SplitMethod, values: number[]): number[] {
  if (!Number.isSafeInteger(total) || total <= 0 || values.length === 0) {
    throw new Error('Enter a positive expense and at least one participant.')
  }
  const weights = method === 'equal' ? values.map(() => 1) : values
  if (weights.some(value => !Number.isSafeInteger(value) || value < 0)) {
    throw new Error('Each share must be nonnegative.')
  }
  const sum = weights.reduce((subtotal, value) => subtotal + BigInt(value), 0n)
  if (method === 'custom') {
    if (sum !== BigInt(total)) throw new Error('Custom shares must add up to the expense total.')
    return [...weights]
  }
  if (method === 'percentage' && sum !== 10000n) {
    throw new Error('Percentages must add up to 100%.')
  }

  const allocations = weights.map((weight, index) => {
    const product = BigInt(total) * BigInt(weight)
    return { index, whole: Number(product / sum), remainder: product % sum }
  })
  const shares = allocations.map(item => item.whole)
  const remaining = total - shares.reduce((subtotal, share) => subtotal + share, 0)
  allocations.sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1)
  for (const { index } of allocations.slice(0, remaining)) shares[index] += 1
  return shares
}

export function formatPaise(paise: number | bigint): string {
  const amount = BigInt(paise)
  const magnitude = amount < 0n ? -amount : amount
  const rupees = new Intl.NumberFormat('en-IN').format(magnitude / 100n)
  const fraction = String(magnitude % 100n).padStart(2, '0')
  return `${amount < 0n ? '−' : ''}₹${rupees}.${fraction}`
}
