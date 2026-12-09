import { useState } from 'react'
import { diastolicMetric, groupVitalReadings, parseBloodPressure, systolicMetric } from './bloodPressure'
import { SavedTextEditor } from './SavedTextEditor'
import { NoteControls } from './NoteControls'
import type { CareStore, Patient } from './care'
import { EditForm, field, kolkataDate, kolkataTime, localInstant, optional } from './forms'
import type { CareData } from './workspace'

const bloodPressure = 'Blood pressure'
const metrics = { [systolicMetric]: 'mmHg', [diastolicMetric]: 'mmHg', Pulse: 'bpm', Temperature: '°C', 'Blood glucose': 'mg/dL', 'Oxygen saturation': '%' } as const

export function Updates({ patient, store, data, refresh }: { patient: Patient; store: CareStore; data: CareData; refresh: () => void }) {
  const writer = patient.membership.role !== 'viewer'
  const [metric, setMetric] = useState<keyof typeof metrics | typeof bloodPressure>(bloodPressure)
  return <>
    <section className="card"><h2>Vitals</h2>
      <ul className="rows">{groupVitalReadings(data.vitals).map(([first, second]) => <li className="stack" key={first.id}>
        <strong>{second ? bloodPressure : first.metric}</strong>
        <span>{second ? `${first.value}/${second.value}` : first.value} {first.unit} · {kolkataDate(new Date(first.measured_at))} {kolkataTime(first.measured_at)}</span>
        {[first, ...(second ? [second] : [])].map(vital =>
          <SavedTextEditor key={vital.id} store={store} patient={patient} entity="vitals" id={vital.id} author={vital.created_by}
            refresh={refresh} fields={[
              { key: 'metric', label: 'Recorded metric', value: vital.metric, required: true },
              { key: 'unit', label: 'Recorded unit', value: vital.unit, required: true },
            ]} />)}
      </li>)}</ul>
      {!data.vitals.length && <p>No vitals have been logged.</p>}
      {writer && <details><summary>Log a vital</summary><EditForm label="Save vital" save={async values => {
        const input = field(values, 'value')
        const measured_at = localInstant(field(values, 'time'))
        if (metric === bloodPressure) {
          await store.recordBloodPressure(patient.id, measured_at, parseBloodPressure(input))
        } else {
          const value = Number(input)
          if (!input || !Number.isFinite(value)) throw new Error('Enter a numeric measurement.')
          await store.add('vitals', patient.id, { metric, value, unit: metrics[metric], measured_at })
        }
        refresh()
      }}>
        <label>Metric<select name="metric" value={metric} onChange={event => setMetric(event.target.value as typeof metric)}>
          <option value={bloodPressure}>Blood pressure (mmHg)</option>
          {Object.entries(metrics).map(([item, unit]) => <option key={item} value={item}>{item} ({unit})</option>)}
        </select></label>
        {metric === bloodPressure
          ? <label>Blood pressure (systolic/diastolic)<input key={metric} name="value" type="text" placeholder="110/50" required /></label>
          : <label>Measured value ({metrics[metric]})<input key={metric} name="value" type="number" step="any" required /></label>}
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
