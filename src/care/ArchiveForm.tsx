import type { ArchiveEntity, CareStore, Patient } from './care'
import { EditForm, field } from './forms'

export const careSafeguardsEnabled = import.meta.env.VITE_ENABLE_CARE_SAFEGUARDS === 'true'

export function ArchiveForm({ store, patient, entity, id, refresh }: {
  store: CareStore; patient: Patient; entity: ArchiveEntity; id: string; refresh: () => void
}) {
  if (!careSafeguardsEnabled || patient.membership.role !== 'owner') return null
  return <details><summary>Archive item</summary>
    <EditForm label="Archive" save={async values => {
      await store.archiveItem(patient.id, entity, id, field(values, 'reason'))
      refresh()
    }}>
      <label>Reason for archiving<textarea name="reason" required /></label>
    </EditForm>
  </details>
}
