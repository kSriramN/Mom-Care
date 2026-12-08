import { z } from 'zod'
import type { PatientDetails } from '../care/care'
import type { CareData } from '../care/workspace'

const text = z.string().trim().min(1).max(50000)
const nullable = text.nullable().optional()
const date = z.iso.date()
const time = z.iso.time()
const instant = z.iso.datetime({ offset: true })

export const sections = {
  medical_records: z.object({ title: text, record_type: text, record_date: date, notes: nullable }),
  medication_schedules: z.object({
    name: text, dose: text, route: text, instructions: nullable,
    schedule_type: z.enum(['fixed', 'conditional', 'sos']),
    times_local: z.array(time).max(48), timezone: text, starts_on: date, ends_on: date.nullable().optional(),
  }).refine(row => row.schedule_type !== 'fixed' || row.times_local.length > 0, 'Fixed medicines require at least one time')
    .refine(row => !row.ends_on || row.ends_on >= row.starts_on, 'Medicine end date precedes the start date'),
  diet_plans: z.object({ description: text, quantity_ml: z.number().positive().nullable().optional(), scheduled_time: time, instructions: nullable }),
  vitals: z.object({ metric: text, value: z.number(), unit: text, measured_at: instant }),
  observations: z.object({ notes: text, created_at: instant.optional() }),
  appointments: z.object({ title: text, starts_at: instant, ends_at: instant.nullable().optional(), location: nullable, notes: nullable })
    .refine(row => !row.ends_at || Date.parse(row.ends_at) > Date.parse(row.starts_at), 'Appointment end must follow its start'),
}

export const transferSchema = z.object({
  format: z.literal('sevasetu-patient'),
  version: z.literal(1),
  profile: z.object({
    name: text.optional(), date_of_birth: date.nullable().optional(),
    conditions: nullable, allergies: nullable, emergency_contact: nullable,
  }).optional(),
  medical_records: z.array(sections.medical_records).max(500).default([]),
  medication_schedules: z.array(sections.medication_schedules).max(500).default([]),
  diet_plans: z.array(sections.diet_plans).max(500).default([]),
  vitals: z.array(sections.vitals).max(500).default([]),
  observations: z.array(sections.observations).max(500).default([]),
  appointments: z.array(sections.appointments).max(500).default([]),
})

export type PatientTransfer = z.output<typeof transferSchema>
export const transferLabels = {
  medical_records: 'Health records', medication_schedules: 'Medication plans', diet_plans: 'Feeding plans',
  vitals: 'Vitals', observations: 'Handover notes', appointments: 'Appointments',
} satisfies Record<keyof typeof sections, string>

export const maxTransferBytes = 2_000_000

export function readTransfer(json: string): PatientTransfer {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    throw new Error('Choose a valid SevaSetu JSON file.')
  }
  const result = transferSchema.safeParse(raw)
  if (!result.success) {
    const issue = result.error.issues[0]
    throw new Error(`Check ${issue.path.join('.') || 'the file format'}: ${issue.message}`)
  }
  return result.data
}

export function exportTransfer(profile: PatientDetails, data: CareData): PatientTransfer {
  return transferSchema.parse({
    format: 'sevasetu-patient', version: 1, profile,
    medical_records: data.records.filter(row => !row.archived_at),
    medication_schedules: data.schedules.filter(row => !row.archived_at),
    diet_plans: data.plans.filter(row => !row.archived_at),
    vitals: data.vitals,
    observations: data.observations,
    appointments: data.appointments,
  })
}
