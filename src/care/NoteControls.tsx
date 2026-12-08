import { useState } from 'react'
import type { CareStore, NoteEntity, Patient } from './care'
import { EditForm, field, useOperation } from './forms'

export function NoteControls({ store, patient, entity, item, refresh }: {
  store: CareStore
  patient: Patient
  entity: NoteEntity
  item: { id: string; created_by: string; notes: string | null }
  refresh: () => void
}) {
  const [edit, setEdit] = useState<{ original: string | null }>()
  const removal = useOperation()
  const member = patient.membership
  if (import.meta.env.VITE_ENABLE_NOTE_CORRECTIONS !== 'true' ||
    (member.role !== 'owner' && (member.role !== 'caregiver' || member.user_id !== item.created_by))) return null

  return <>
    <div className="tabs">
      <button type="button" className="secondary" aria-expanded={!!edit} onClick={() => setEdit(edit ? undefined : { original: item.notes })}>
        {edit ? 'Cancel edit' : item.notes ? 'Edit note' : 'Add note'}
      </button>
      {item.notes !== null && <button type="button" className="secondary" disabled={removal.busy} onClick={() => {
        if (window.confirm('Remove this note from the patient view? The previous text will remain in the owner’s audit history.')) {
          void removal.run(async () => {
            await store.correctNote(patient.id, entity, item.id, item.notes, null)
            setEdit(undefined)
            refresh()
          })
        }
      }}>Remove note</button>}
    </div>
    {removal.error && <p role="alert" className="error">{removal.error}</p>}
    {edit && <EditForm label="Save note changes" save={async values => {
      const note = field(values, 'note')
      if (!note) throw new Error('Enter note text or use Remove note.')
      await store.correctNote(patient.id, entity, item.id, edit.original, note)
      setEdit(undefined)
      refresh()
    }}>
      <label>Note<textarea name="note" defaultValue={edit.original ?? ''} required /></label>
    </EditForm>}
  </>
}
