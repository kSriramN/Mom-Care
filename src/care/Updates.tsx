import { SavedTextEditor } from './SavedTextEditor'
import { NoteControls } from './NoteControls'
import type { CareStore, Patient } from './care'
import { EditForm, field, kolkataDate, kolkataTime, localInstant, optional } from './forms'
import type { CareData } from './workspace'

const metrics = { 'Systolic blood pressure': 'mmHg', 'Diastolic blood pressure': 'mmHg', Pulse: 'bpm', Temperature: '°C', 'Blood glucose': 'mg/dL', 'Oxygen saturation': '%' } as const

export function Updates({ patient, store, data, refresh }: { patient: Patient; store: CareStore; data: CareData; refresh: () => void }) {
  const writer = patient.membership.role !== 'viewer'
  return <>
    <section className="card"><h2>Vitals</h2>
      <ul className="rows">{data.vitals.map(vital => <li className="stack" key={vital.id}>
        <strong>{vital.metric}</strong><span>{vital.value} {vital.unit} · {kolkataDate(new Date(vital.measured_at))} {kolkataTime(vital.measured_at)}</span>
        <SavedTextEditor store={store} patient={patient} entity="vitals" id={vital.id} author={vital.created_by}
          refresh={refresh} fields={[
            { key: 'metric', label: 'Recorded metric', value: vital.metric, required: true },
            { key: 'unit', label: 'Recorded unit', value: vital.unit, required: true },
          ]} />
      </li>)}</ul>
      {!data.vitals.length && <p>No vitals have been logged.</p>}
      {writer && <details><summary>Log a vital</summary><EditForm label="Save vital" save={async values => {
        const metric = field(values, 'metric') as keyof typeof metrics
        await store.add('vitals', patient.id, {
          metric, value: Number(field(values, 'value')), unit: metrics[metric], measured_at: localInstant(field(values, 'time')),
        })
        refresh()
      }}>
        <label>Metric<select name="metric">{Object.entries(metrics).map(([metric, unit]) => <option key={metric} value={metric}>{metric} ({unit})</option>)}</select></label>
        <label>Measured value<input name="value" type="number" step="any" required /></label>
        <label>Measured at (IST)<input name="time" type="datetime-local" required /></label>
      </EditForm></details>}
    </section>
    <section className="card"><h2>Observations and handover</h2>
      <ul className="rows">{data.observations.map(item => <li className="stack" key={item.id}>
        <p>{item.notes}</p><small>{kolkataDate(new Date(item.created_at))} {kolkataTime(item.created_at)} · {item.created_by === patient.membership.user_id ? 'You' : item.created_by}</small>
        <NoteControls store={store} patient={patient} entity="observations" item={item} refresh={refresh} />
      </li>)}</ul>
      {!data.observations.length && <p>No handover notes have been logged.</p>}
      {writer && <EditForm label="Post handover note" save={async values => {
        const notes = field(values, 'notes')
        if (!notes) throw new Error('Enter a handover note.')
        await store.add('observations', patient.id, { notes })
        refresh()
      }}><label>Handover note<textarea name="notes" required /></label></EditForm>}
    </section>
  </>
}

export function Appointments({ patient, store, data, refresh }: { patient: Patient; store: CareStore; data: CareData; refresh: () => void }) {
  return <section className="card"><h2>Appointments</h2>
    <ul className="rows">{data.appointments.map(item => <li className="stack" key={item.id}>
      <strong>{item.title}</strong><p>{kolkataDate(new Date(item.starts_at))} {kolkataTime(item.starts_at)} {item.location && `· ${item.location}`}</p>
      {item.notes && <p>{item.notes}</p>}
      <SavedTextEditor store={store} patient={patient} entity="appointments" id={item.id} author={item.created_by}
        refresh={refresh} fields={[
          { key: 'title', label: 'Appointment title', value: item.title, required: true },
          { key: 'location', label: 'Location', value: item.location },
        ]} />
      <NoteControls store={store} patient={patient} entity="appointments" item={item} refresh={refresh} />
    </li>)}</ul>
    {!data.appointments.length && <p>No appointments have been added.</p>}
    {patient.membership.role !== 'viewer' && <details><summary>Add appointment</summary>
      <EditForm label="Save appointment" save={async values => {
        const starts_at = localInstant(field(values, 'start'))
        const ends_at = optional(values, 'end') ? localInstant(field(values, 'end')) : null
        if (ends_at && ends_at <= starts_at) throw new Error('Choose an end after the start.')
        await store.add('appointments', patient.id, {
          title: field(values, 'title'), starts_at, ends_at, location: optional(values, 'location'), notes: optional(values, 'notes'),
        })
        refresh()
      }}>
        <label>Title<input name="title" required /></label>
        <div className="form-row"><label>Starts (IST)<input name="start" type="datetime-local" required /></label>
          <label>Ends (IST)<input name="end" type="datetime-local" /></label></div>
        <label>Location<input name="location" /></label>
        <label>Notes<textarea name="notes" /></label>
      </EditForm>
    </details>}
  </section>
}
