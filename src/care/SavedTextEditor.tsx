import { useState } from 'react'
import type { CareStore, Patient, TextEntity } from './care'
import { EditForm, field } from './forms'

type TextField = { key: string; label: string; value: string | null; required?: boolean; multiline?: boolean }
type Props = {
  store: CareStore; patient: Patient; entity: TextEntity; id: string
  author?: string | null; fields: TextField[]; refresh: () => void
  replacement?: (values: Record<string, string | null>) => Promise<void>
}

export function SavedTextEditor({ store, patient, entity, id, author, fields, refresh, replacement }: Props) {
  const [original, setOriginal] = useState<TextField[]>()
  const [values, setValues] = useState<Record<string, string>>({})
  const role = patient.membership.role
  if (role !== 'owner' && (role !== 'caregiver' || !author || author !== patient.membership.user_id)) return null

  function open() {
    setOriginal(fields)
    setValues(Object.fromEntries(fields.map(item => [item.key, item.value ?? ''])))
  }

  return <div className="saved-text">
    {!original ? <button type="button" className="secondary" onClick={open}>
      {replacement ? 'Create corrected draft' : 'Edit saved text'}
    </button> : <>
      {replacement && <p>This creates an unverified draft. The verified plan stays in effect until the treating team confirms a replacement and you archive the old plan.</p>}
      <EditForm label={replacement ? 'Save corrected draft' : 'Save text changes'} save={async data => {
        const expected = Object.fromEntries(original.map(item => [item.key, item.value]))
        const next = Object.fromEntries(original.map(item => {
          const value = field(data, item.key) || null
          if (item.required && value === null) throw new Error(`${item.label} is required.`)
          return [item.key, value]
        }))
        if (replacement && original.every(item => next[item.key] === item.value)) throw new Error('Change at least one field before saving a corrected draft.')
        if (replacement) await replacement(next)
        else await store.correctSavedText(patient.id, entity, id, expected, next)
        setOriginal(undefined)
        refresh()
      }}>
        {original.map(item => <div className="saved-field" key={item.key}>
          <label>{item.label}
            {item.multiline
              ? <textarea name={item.key} required={item.required} maxLength={50000} value={values[item.key]}
                onChange={event => setValues({ ...values, [item.key]: event.target.value })} />
              : <input name={item.key} required={item.required} maxLength={50000} value={values[item.key]}
                onChange={event => setValues({ ...values, [item.key]: event.target.value })} />}
          </label>
          {!item.required && <button type="button" className="secondary" disabled={!values[item.key]}
            onClick={() => setValues({ ...values, [item.key]: '' })}>Clear {item.label.toLowerCase()}</button>}
        </div>)}
        <button type="button" className="secondary" onClick={() => setOriginal(undefined)}>Cancel</button>
      </EditForm>
    </>}
  </div>
}
