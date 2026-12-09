import type { PatientTransfer } from '../transfer/transfer'

export type Role = 'owner' | 'caregiver' | 'viewer'
export type Member = { user_id: string; role: Role; finance_access: boolean }
export type PatientDetails = { name: string; date_of_birth: string | null; conditions: string | null; allergies: string | null; emergency_contact: string | null }
export type Patient = PatientDetails & { id: string; membership: Member }
type Row = { id: string }
export type Tables = {
  medical_records: Row & { created_by: string; title: string; record_type: string; record_date: string; notes: string | null; archived_at: string | null }
  documents: Row & { created_by: string; record_id: string | null; filename: string; object_path: string }
  medication_schedules: Row & { record_id?: string | null; name: string; dose: string; route: string; instructions: string | null; schedule_type: 'fixed' | 'conditional' | 'sos'; times_local: string[]; timezone: string; starts_on: string; ends_on: string | null; verified_at: string | null; verified_by: string | null; archived_at: string | null }
  dose_occurrences: Row & { schedule_id: string; scheduled_at: string; status: 'pending' | 'claimed' | Outcome; claimed_by: string | null; notes: string | null }
  diet_plans: Row & { description: string; quantity_ml: number | null; scheduled_time: string; instructions: string | null; verified_at: string | null; archived_at: string | null }
  feed_logs: Row & { created_by: string; plan_id: string; scheduled_at: string; actual_ml: number | null; flush_ml: number | null; notes: string | null }
  vitals: Row & { created_by: string; metric: string; value: number; unit: string; measured_at: string }
  observations: Row & { notes: string; created_at: string; created_by: string }
  appointments: Row & { created_by: string; title: string; starts_at: string; ends_at: string | null; location: string | null; notes: string | null }
  expense_events: Row & { created_by: string; title: string; starts_on: string; status: 'open' | 'closed' }
  expenses: Row & { created_by: string; event_id: string | null; title: string; category: string; amount_paise: number; paid_on: string; recurring?: boolean; payer_name?: string | null; notes: string | null; voided_at?: string | null }
  expense_participants: Row & { created_by: string; name: string; event_id: string }
  settlements: Row & { event_id: string; from_participant: string; to_participant: string; amount_paise: number; paid_at: string; reverses_id?: string | null }
}
export type ArchiveEntity = 'medical_record' | 'medication_schedule' | 'diet_plan'
export type Outcome = 'given' | 'not_given' | 'uncertain'
export type CareTable = keyof Tables
type Insertable = 'medical_records' | 'medication_schedules' | 'diet_plans' | 'feed_logs' | 'vitals' | 'observations' | 'appointments'
export type ExpenseInput = {
  p_request: string; p_patient: string; p_event: string | null; p_title: string; p_category: string;
  p_amount: number; p_paid_on: string; p_recurring: boolean; p_payer_name: string | null;
  p_payer: string | null; p_participants: string[]; p_shares: number[];
}
export type ExpenseAmendment = {
  p_patient: string; p_expense: string; p_amount: number; p_paid_on: string
  p_payer: string | null; p_participants: string[] | null; p_shares: number[] | null
}
export type NoteEntity = 'observations' | 'medical_records' | 'appointments'

export type TextEntity = 'medical_records' | 'documents' | 'appointments' | 'medication_schedules'
  | 'diet_plans' | 'feed_logs' | 'dose_occurrences' | 'vitals' | 'expenses' | 'expense_events' | 'expense_participants'
type TextValues = Record<string, string | null>

export interface CareStore {
  correctSavedText(patient: string, entity: TextEntity, id: string, expected: TextValues, values: TextValues): Promise<void>
  importPatient(patient: string, data: PatientTransfer): Promise<boolean>
  correctNote(patient: string, entity: NoteEntity, id: string, expected: string | null, note: string | null): Promise<void>
  eventBalances(patient: string, event: string): Promise<{ participant_id: string; balance: number }[]>
  createEvent(patient: string, title: string, start: string, end: string | null): Promise<void>
  addParticipant(patient: string, event: string, name: string): Promise<void>
  recordExpense(input: ExpenseInput): Promise<void>
  amendExpense(input: ExpenseAmendment): Promise<void>
  voidExpense(patient: string, expense: string, reason: string): Promise<void>
  settle(request: string, patient: string, event: string, from: string, to: string, amount: number): Promise<void>
  reverseSettlement(patient: string, event: string, settlement: string): Promise<void>
  closeEvent(patient: string, event: string): Promise<void>
  patients(userId: string): Promise<Patient[]>
  createPatient(name: string, birth: string | null): Promise<string>
  updatePatient(id: string, data: PatientDetails): Promise<void>
  members(patient: string): Promise<Member[]>
  setMember(patient: string, user: string, role: Exclude<Role, 'owner'>, finance: boolean): Promise<void>
  createInvitation(patient: string, email: string, role: Exclude<Role, 'owner'>, finance: boolean): Promise<string>
  acceptInvitation(token: string): Promise<void>
  revokeMember(patient: string, user: string): Promise<void>
  list<T extends CareTable>(table: T, patient: string, order: keyof Tables[T] & string): Promise<Tables[T][]>
  add<T extends Insertable>(table: T, patient: string, data: Partial<Omit<Tables[T], 'id'>>): Promise<void>
  recordBloodPressure(patient: string, measuredAt: string, reading: { systolic: number; diastolic: number }): Promise<void>
  archiveItem(patient: string, entity: ArchiveEntity, id: string, reason: string): Promise<void>
  reconcileDose(id: string, status: Exclude<Outcome, 'uncertain'>, notes: string): Promise<void>
  confirmMedicationDraft(patient: string, schedule: Tables['medication_schedules'], start: string, end: string | null): Promise<void>
  createDose(schedule: string, time: string): Promise<void>
  claimDose(dose: string): Promise<void>
  giveDose(dose: string): Promise<void>
  prepareDoses(patient: string, date: string): Promise<number>
  finishDose(dose: string, outcome: Outcome, notes: string | null): Promise<void>
  upload(patient: string, record: string, file: File): Promise<void>
  openDocument(path: string): Promise<Blob>
}
