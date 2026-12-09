import type { ArchiveEntity, CareStore, Patient } from './care'
import { EditForm, field } from './forms'

export const careSafeguardsEnabled = import.meta.env.VITE_ENABLE_CARE_SAFEGUARDS === 'true'

export function ArchiveForm({ store, patient, entity, id, refresh }: {
  store: CareStore; patient: Patient; entity: ArchiveEntity; id: string; refresh: () => void
}) {
  const record = entity === 'medical_record'
  if (patient.membership.role !== 'owner' || (!record && !careSafeguardsEnabled)) return null
  return <details><summary>{record ? 'Remove record' : 'Archive item'}</summary>
    {record && <p>Remove this record from the active list. Its history and attachments will be kept.</p>}
    <EditForm label={record ? 'Move to archive' : 'Archive'} save={async values => {
      await store.archiveItem(patient.id, entity, id, field(values, 'reason'))
      refresh()
    }}>
      <label>Reason for archiving<textarea name="reason" required /></label>
    </EditForm>
  </details>
}
