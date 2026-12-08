import type { CareStore } from './care'

export async function loadCare(store: CareStore, patient: string, finance: boolean) {
  const [
    records, documents, schedules, doses, plans, feeds, vitals, observations, appointments,
    events, expenses, participants, settlements,
  ] = await Promise.all([
    store.list('medical_records', patient, 'record_date'),
    store.list('documents', patient, 'filename'),
    store.list('medication_schedules', patient, 'starts_on'),
    store.list('dose_occurrences', patient, 'scheduled_at'),
    store.list('diet_plans', patient, 'scheduled_time'),
    store.list('feed_logs', patient, 'scheduled_at'),
    store.list('vitals', patient, 'measured_at'),
    store.list('observations', patient, 'created_at'),
    store.list('appointments', patient, 'starts_at'),
    finance ? store.list('expense_events', patient, 'starts_on') : [],
    finance ? store.list('expenses', patient, 'paid_on') : [],
    finance ? store.list('expense_participants', patient, 'name') : [],
    finance ? store.list('settlements', patient, 'paid_at') : [],
  ])
  return { records, documents, schedules, doses, plans, feeds, vitals, observations, appointments, events, expenses, participants, settlements }
}

export type CareData = Awaited<ReturnType<typeof loadCare>>
