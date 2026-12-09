import type { Tables } from './care'

export const systolicMetric = 'Systolic blood pressure'
export const diastolicMetric = 'Diastolic blood pressure'

export function parseBloodPressure(input: string): { systolic: number; diastolic: number } {
  const match = /^(\d+)\s*\/\s*(\d+)$/.exec(input.trim())
  if (match) {
    const systolic = Number(match[1])
    const diastolic = Number(match[2])
    if (Number.isSafeInteger(systolic) && systolic > 0 && Number.isSafeInteger(diastolic) && diastolic > 0) {
      return { systolic, diastolic }
    }
  }
  throw new Error('Enter both blood pressure numbers in systolic/diastolic format, such as 110/50.')
}

type Vital = Tables['vitals']
type VitalReading = [Vital] | [Vital, Vital]

export function groupVitalReadings(vitals: Vital[]): VitalReading[] {
  const candidates = new Map<string, Vital[]>()
  const keyFor = (vital: Vital) => `${vital.created_by}:${Date.parse(vital.measured_at)}`
  for (const vital of vitals) {
    if (vital.unit !== 'mmHg' || ![systolicMetric, diastolicMetric].includes(vital.metric)) continue
    const key = keyFor(vital)
    const group = candidates.get(key) ?? []
    group.push(vital)
    candidates.set(key, group)
  }

  const paired = new Set<string>()
  const readings: VitalReading[] = []
  for (const vital of vitals) {
    if (paired.has(vital.id)) continue
    const group = candidates.get(keyFor(vital))
    if (group?.length === 2 && group.includes(vital) && group[0].metric !== group[1].metric) {
      const [first, second] = group[0].metric === systolicMetric ? group : [group[1], group[0]]
      readings.push([first, second])
      paired.add(first.id)
      paired.add(second.id)
    } else {
      readings.push([vital])
    }
  }
  return readings
}
