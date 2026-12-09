import { systolicMetric, diastolicMetric } from './bloodPressure'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { CareStore, Member, Patient, PatientDetails, Tables } from './care'

const bucket = 'sevasetu-medical'
const allowedFiles = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']

export function createCareStore(client: SupabaseClient): CareStore {
  async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await client.rpc(name, args)
    if (error) throw error
    return data as T
  }
  return {
    async correctSavedText(p_patient, p_entity, p_id, p_expected, p_values) {
      const { error } = await client.rpc('correct_saved_text', { p_patient, p_entity, p_id, p_expected, p_values })
      if (error?.code === '40001') throw new Error('This text changed. Refresh before trying again.')
      if (error?.code === 'PGRST202') throw new Error('Saved text editing needs Supabase migration 006.')
      if (error) throw new Error('Could not save the changes. Check your access and whether the entry is locked.')
    },
    importPatient: (p_patient, p_data) => rpc<boolean>('import_patient_transfer', { p_patient, p_data }),
    async correctNote(p_patient, p_entity, p_id, p_expected, p_note) {
      const { error } = await client.rpc('correct_care_note', { p_patient, p_entity, p_id, p_expected, p_note })
      if (error?.code === '40001') throw new Error('This note changed. Refresh before trying again.')
      if (error) throw new Error('The note could not be changed. Check your permissions and try again.')
    },
    eventBalances: (p_patient, p_event) => rpc('expense_balances', { p_patient, p_event }),
    createEvent: (p_patient, p_title, p_start, p_end) => rpc('create_expense_event', { p_patient, p_title, p_start, p_end }),
    addParticipant: (p_patient, p_event, p_name) => rpc('add_expense_participant', { p_patient, p_event, p_name }),
    async correctExpenseAmount(p_patient, p_expense, p_expected, p_amount) {
      const { error } = await client.rpc('correct_expense_amount', { p_patient, p_expense, p_expected, p_amount })
      if (error?.code === 'PGRST202') throw new Error('Changing expense amounts requires Supabase migration 009.')
      if (error?.code === '40001') throw new Error('The amount changed. Refresh before trying again.')
      if (error?.code === '55000') throw new Error('Reverse existing event settlements before changing expense amounts.')
      if (error) throw new Error('Could not change the amount. Check your access and whether the event is open.')
    },
    recordExpense: input => rpc('record_expense', input),
    settle: (p_request, p_patient, p_event, p_from, p_to, p_amount) => rpc('record_settlement', { p_request, p_patient, p_event, p_from, p_to, p_amount }),
    reverseSettlement: (p_patient, p_event, p_settlement) => rpc('reverse_settlement', { p_patient, p_event, p_settlement }),
    closeEvent: (p_patient, p_event) => rpc('close_expense_event', { p_patient, p_event }),
    async patients(userId) {
      const { data, error } = await client.from('patients')
        .select('id,name,date_of_birth,conditions,allergies,emergency_contact,patient_members!inner(user_id,role,finance_access)')
        .eq('patient_members.user_id', userId)
        .order('name')
      if (error) throw error
      return (data as (PatientDetails & { id: string; patient_members: Member[] })[]).map(({ patient_members, ...patient }): Patient =>
        ({ ...patient, membership: patient_members[0] }))
    },
    createPatient: (p_name, p_dob) => rpc<string>('create_patient', { p_name, p_dob }),
    async updatePatient(id, data) {
      const { data: updated, error } = await client.from('patients').update(data).eq('id', id).select('id').single()
      if (error || !updated) throw error ?? new Error('Patient update was denied.')
    },
    async members(patient) {
      const { data, error } = await client.from('patient_members').select('user_id,role,finance_access').eq('patient_id', patient)
      if (error) throw error
      return data as Member[]
    },
    setMember: (p_patient, p_user, p_role, p_finance) => rpc('set_caregiver', { p_patient, p_user, p_role, p_finance }),
    async createInvitation(p_patient, p_email, p_role, p_finance) {
      const { data, error } = await client.rpc('create_caregiver_invitation', { p_patient, p_email, p_role, p_finance })
      if (error?.code === 'PGRST202') throw new Error('Caregiver invitations require Supabase migration 008.')
      if (error || typeof data !== 'string') throw new Error('Could not create the invitation. Check the email and your access.')
      return data
    },
    async acceptInvitation(p_token) {
      const { error } = await client.rpc('accept_caregiver_invitation', { p_token })
      if (error) throw new Error('This invitation could not be accepted. Check that you signed in with the invited, confirmed email. If the link expired, ask the owner for a new one.')
    },
    revokeMember: (p_patient, p_user) => rpc('revoke_caregiver', { p_patient, p_user }),
    async list(table, patient, order) {
      const { data, error } = await client.from(table).select('*').eq('patient_id', patient).order(order, { ascending: false })
      if (error) throw error
      return data as Tables[typeof table][]
    },
    async add(table, patient, data) {
      const result = await client.from(table).insert({ ...data, patient_id: patient })
      if (result.error) throw result.error
    },
    async recordBloodPressure(patient, measuredAt, reading) {
      const base = { patient_id: patient, measured_at: measuredAt, unit: 'mmHg' }
      const { error } = await client.from('vitals').insert([
        { ...base, metric: systolicMetric, value: reading.systolic },
        { ...base, metric: diastolicMetric, value: reading.diastolic },
      ])
      if (error) throw error
    },
    async archiveItem(p_patient, p_entity, p_id, p_reason) {
      const { error } = await client.rpc('archive_care_item', { p_patient, p_entity, p_id, p_reason })
      if (error?.code === 'PGRST202' && p_entity === 'medical_record') {
        throw new Error('Record removal requires Supabase migration 003.')
      }
      if (error) throw error
    },
    reconcileDose: (p_id, p_status, p_notes) => rpc('reconcile_dose', { p_id, p_status, p_notes }),
    async confirmMedicationDraft(p_patient, schedule, p_start, p_end) {
      const { name, dose, route, instructions, schedule_type, times_local, timezone } = schedule
      const { error } = await client.rpc('confirm_medication_draft', {
        p_patient, p_schedule: schedule.id, p_start, p_end,
        p_expected: { name, dose, route, instructions, schedule_type, times_local, timezone },
      })
      if (error?.code === 'PGRST202') throw new Error('Confirming drafts requires Supabase migration 007.')
      if (error?.code === '40001') throw new Error('The draft changed. Refresh before confirming.')
      if (error?.message.includes('Overlapping confirmed plan')) throw new Error('Review the existing confirmed plan for this medicine before continuing.')
      if (error) throw new Error('Could not confirm this draft. Review its dates and your access.')
    },
    createDose: (p_schedule, p_time) => rpc('create_dose', { p_schedule, p_time }),
    claimDose: p_id => rpc('claim_dose', { p_id }),
    finishDose: (p_id, p_status, p_notes) => rpc('finish_dose', { p_id, p_status, p_notes }),
    async upload(patient, record, file) {
      if (!allowedFiles.includes(file.type) || file.size === 0 || file.size > 10 * 1024 * 1024) {
        throw new Error('Choose a PDF, JPEG, PNG, or WebP up to 10 MB.')
      }
      const path = `${patient}/${crypto.randomUUID()}`
      const { error: uploadError } = await client.storage.from(bucket).upload(path, file, { contentType: file.type })
      if (uploadError) throw new Error('File upload failed.')
      const { error } = await client.from('documents').insert({ patient_id: patient, record_id: record, filename: file.name, object_path: path })
      if (error) {
        throw new Error('The file was uploaded privately, but linking failed. Ask an administrator to reconcile the upload.')
      }
    },
    async openDocument(path) {
      const { data, error } = await client.storage.from(bucket).download(path, {}, { cache: 'no-store' })
      if (error || !data) throw new Error('The private file could not be downloaded.')
      return data
    },
  }
}
