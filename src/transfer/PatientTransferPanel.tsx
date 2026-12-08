import { useRef, useState } from 'react'
import type { CareStore, Patient } from '../care/care'
import { useOperation } from '../care/forms'
import { loadCare } from '../care/workspace'
import { exportTransfer, maxTransferBytes, readTransfer, transferLabels, type PatientTransfer } from './transfer'

export default function PatientTransferPanel({ patient, store, refresh }: {
  patient: Patient; store: CareStore; refresh: () => void
}) {
  const [draft, setDraft] = useState<PatientTransfer>()
  const [confirmed, setConfirmed] = useState(false)
  const [message, setMessage] = useState('')
  const fileField = useRef<HTMLInputElement>(null)
  const operation = useOperation()
  const entries = Object.entries(transferLabels) as [keyof typeof transferLabels, string][]

  return <section className="card">
    <h2>Import and export patient data</h2>
    <p>Export or import the profile, health records, medication and feeding plans, vitals, handover notes, and appointments. Attachments, administration logs, bills, and caregiver access stay in the app.</p>
    <p>The export contains private health information. Store it somewhere only authorized people can access.</p>
    <button className="secondary" disabled={operation.busy} onClick={() => void operation.run(async () => {
      setMessage('')
      const data = await loadCare(store, patient.id, false)
      const output = JSON.stringify(exportTransfer(patient, data), null, 2)
      const blob = new Blob([output], { type: 'application/json' })
      if (blob.size > maxTransferBytes) throw new Error('The export exceeds the 2 MB transfer limit.')
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'sevasetu-patient.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setMessage('Export prepared.')
    })}>Download patient export</button>
    <label>SevaSetu JSON file
      <input ref={fileField} type="file" accept=".json,application/json" disabled={operation.busy} onChange={event => {
        const file = event.target.files?.[0]
        setDraft(undefined)
        setConfirmed(false)
        setMessage('')
        if (!file) return
        void operation.run(async () => {
          if (file.size > maxTransferBytes) throw new Error('Choose a JSON file under 2 MB.')
          setDraft(readTransfer(await file.text()))
        })
      }} />
    </label>
    {draft && <>
      <h3>Review import into {patient.name}</h3>
      {draft.profile?.name && <p>Patient name in file: {draft.profile.name}</p>}
      <p>Import fills blank profile fields and adds entries. Imported medication and feeding plans are unverified.</p>
      {draft.profile && <details><summary>Review profile fields</summary>
        <pre>{JSON.stringify(draft.profile, null, 2)}</pre>
      </details>}
      {entries.map(([key, label]) => draft[key].length > 0 &&
        <details key={key}><summary>{label} ({draft[key].length})</summary>
          <pre>{JSON.stringify(draft[key], null, 2)}</pre>
        </details>)}
      <label className="check"><input type="checkbox" checked={confirmed} disabled={operation.busy}
        onChange={event => setConfirmed(event.target.checked)} /> I checked the patient and reviewed the import</label>
      <button className="primary" disabled={!confirmed || operation.busy} onClick={() => void operation.run(async () => {
        const imported = await store.importPatient(patient.id, draft)
        setDraft(undefined)
        setConfirmed(false)
        if (fileField.current) fileField.current.value = ''
        setMessage(imported ? 'Import completed.' : 'This file has already been imported for this patient.')
        refresh()
      })}>{operation.busy ? 'Working…' : 'Import reviewed data'}</button>
    </>}
    {operation.error && <p className="error" role="alert">{operation.error}</p>}
    {message && <p role="status">{message}</p>}
  </section>
}
