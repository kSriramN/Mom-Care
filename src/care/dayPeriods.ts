export const dayPeriods = ['Morning', 'Lunch', 'Dinner'] as const
export type DayPeriod = typeof dayPeriods[number]

const hourInKolkata = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23',
})

export function periodForLocalTime(time: string): DayPeriod {
  const hour = Number(time.slice(0, 2))
  return hour < 12 ? 'Morning' : hour < 17 ? 'Lunch' : 'Dinner'
}

export function periodForInstant(instant: Date): DayPeriod {
  return periodForLocalTime(hourInKolkata.format(instant))
}
