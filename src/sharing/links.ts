import { formatPaise } from '../finance/split'

export function expenseSummary(total: number, shares: number[]): string {
  return ['Expense split', `Total: ${formatPaise(total)}`,
    ...shares.map((share, i) => `Participant ${i + 1}: ${formatPaise(share)}`),
  ].join('\n')
}

export function whatsappDraft(summary: string): string {
  const url = new URL('https://wa.me/')
  url.searchParams.set('text', summary)
  return url.toString()
}

export function whatsappAppLink(currentUrl: string): string {
  return whatsappDraft(`Open SevaSetu: ${new URL('/', currentUrl).href}`)
}

export type CalendarEvent = 'Medicine reminder' | 'Doctor appointment'

export function calendarDraft(event: CalendarEvent, start: string, end: string): string {
  const indianTime = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return Number.NaN
    const wallClock = Date.parse(value + ':00Z')
    if (!Number.isFinite(wallClock) || new Date(wallClock).toISOString().slice(0, 16) !== value) return Number.NaN
    return Date.parse(value + ':00+05:30')
  }
  const startTime = indianTime(start)
  const endTime = indianTime(end)
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime) {
    throw new Error('Enter a valid start and a later end time.')
  }
  const googleTime = (value: number) => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, '')
  const url = new URL('https://calendar.google.com/calendar/render')
  url.search = new URLSearchParams({
    action: 'TEMPLATE', text: event, ctz: 'Asia/Kolkata', dates: `${googleTime(startTime)}/${googleTime(endTime)}`,
  }).toString()
  return url.toString()
}
