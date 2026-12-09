import { SavedTextEditor } from './SavedTextEditor'
import { NoteControls } from './NoteControls'
import { ArchiveForm } from './ArchiveForm'
import { useState } from 'react'
import type { CareStore, Patient } from './care'
import { EditForm, field, kolkataDate, optional, useOperation } from './forms'
import type { CareData } from './workspace'

export function Records({ patient, store, data, refresh }: { patient: Patient; store: CareStore; data: CareData; refresh: () => void }) {
  const [search, setSearch] = useState('')
  const download = useOperation()
  const canWrite = patient.membership.role !== 'viewer'
  const archived = data.records.filter(record => record.archived_at)
  const records = data.records.filter(record => !record.archived_at &&
    `${record.title} ${record.record_type}`.toLowerCase().includes(search.trim().toLowerCase()))

  return <>
    {canWrite && <details className="card"><summary>Add record</summary>
      <EditForm label="Save record" save={async values => {
        await store.add('medical_records', patient.id, {
          title: field(values, 'title'), record_type: field(values, 'type'), record_date: field(values, 'date'), notes: optional(values, 'notes'),
        })
        refresh()
      }}>
        <label>Title<input name="title" required /></label>
        <label>Type<select name="type"><option>Visit</option><option>Prescription</option><option>Report</option><option>Other</option></select></label>
        <label>Date<input name="date" type="date" defaultValue={kolkataDate()} required /></label>
        <label>Notes<textarea name="notes" /></label>
      </EditForm>
    </details>}
    <section className="card">
      <label>Search health records<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
      {download.error && <p className="error" role="alert">{download.error}</p>}
      {records.length === 0 && <p>No matching records.</p>}
      {records.map(record => <details className="record" key={record.id}>
        <summary><strong>{record.title}</strong><span>{record.record_type} · {record.record_date}</span></summary>
        {record.notes && <p>{record.notes}</p>}
        <SavedTextEditor store={store} patient={patient} entity="medical_records" id={record.id} author={record.created_by}
          refresh={refresh} fields={[
            { key: 'title', label: 'Record title', value: record.title, required: true },
            { key: 'record_type', label: 'Record type', value: record.record_type, required: true },
          ]} />
        <NoteControls store={store} patient={patient} entity="medical_records" item={record} refresh={refresh} />
        <ul className="rows">{data.documents.filter(file => file.record_id === record.id).map(file => <li key={file.id}>
          <div><span>{file.filename}</span>
            <SavedTextEditor store={store} patient={patient} entity="documents" id={file.id} author={file.created_by}
              refresh={refresh} fields={[{ key: 'filename', label: 'File name', value: file.filename, required: true }]} />
          </div>
          <button className="secondary" disabled={download.busy} onClick={() => void download.run(async () => {
            const blob = await store.openDocument(file.object_path)
            const url = URL.createObjectURL(blob)
            const link = document.createElement('a')
            link.href = url
            link.download = file.filename
            link.click()
            setTimeout(() => URL.revokeObjectURL(url), 1000)
          })}>Download</button>
        </li>)}</ul>
        {canWrite && <EditForm label="Attach private file" save={async values => {
          const file = values.get('file')
          if (!(file instanceof File)) throw new Error('Choose a file.')
          await store.upload(patient.id, record.id, file)
          refresh()
        }}>
          <label>Attachment<input type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/webp" required /></label>
        </EditForm>}
        <ArchiveForm store={store} patient={patient} entity="medical_record" id={record.id} refresh={refresh} />
      </details>)}
    </section>
    {patient.membership.role === 'owner' && archived.length > 0 && <details className="card">
      <summary>Archived records ({archived.length})</summary>
      <ul className="rows">{archived.map(record => <li key={record.id}>
        <strong>{record.title}</strong><span>{record.record_date}</span>
      </li>)}</ul>
    </details>}
  </>
}
