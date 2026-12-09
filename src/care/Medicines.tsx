import { DoseActions, doseLabels, useAutoPrepareDoses } from './DoseActions'
import { displayInstructions } from './displayInstructions'
import { SavedTextEditor } from './SavedTextEditor'
import { ArchiveForm, careSafeguardsEnabled } from './ArchiveForm'
import { useState } from 'react'
import { Pill } from 'lucide-react'
import type { CareStore, Outcome, Patient, Tables } from './care'
import { EditForm, field, kolkataDate, kolkataTime, optional } from './forms'
import type { CareData } from './workspace'

function Dose({ dose, schedule, patient, store, refresh }: { dose: Tables['dose_occurrences']; schedule?: Tables['medication_schedules']; patient: Patient; store: CareStore; refresh: () => void }) {
  const writer = patient.membership.role !== 'viewer'
  return <li className="dose">
    <div className="section-icon"><Pill size={20} aria-hidden="true" /></div>
    <div className="dose-details">
      <strong>{schedule?.name ?? 'Medicine'}</strong>
      <p>{kolkataTime(dose.scheduled_at)}{schedule && ` · ${schedule.dose} · ${schedule.route}`}</p>
      {schedule?.instructions && <details><summary>Prescriber instructions</summary><p>{displayInstructions(schedule.instructions)}</p></details>}
      <DoseActions dose={dose} schedule={schedule} patient={patient} store={store} refresh={refresh} />
      {dose.status === 'claimed' && writer && dose.claimed_by === patient.membership.user_id &&
        <EditForm label="Record outcome" save={async values => {
          await store.finishDose(dose.id, field(values, 'outcome') as Outcome, optional(values, 'notes'))
          refresh()
        }}>
          <label>Administration outcome<select name="outcome" required defaultValue="">
            <option value="" disabled>Choose outcome</option><option value="given">Given</option>
            <option value="not_given">Not given</option><option value="uncertain">Uncertain</option>
          </select></label>
          <label>Notes<textarea name="notes" /></label>
        </EditForm>}
      {dose.notes && <p>{dose.notes}</p>}
      {['given', 'not_given', 'uncertain'].includes(dose.status) &&
        <SavedTextEditor store={store} patient={patient} entity="dose_occurrences" id={dose.id} author={dose.claimed_by}
          refresh={refresh} fields={[{ key: 'notes', label: 'Administration note', value: dose.notes, multiline: true }]} />}
      {dose.status === 'uncertain' && <p>Ask the care team to reconcile this dose before taking further action.</p>}
      {dose.status === 'uncertain' && careSafeguardsEnabled && patient.membership.role === 'owner' &&
        <details><summary>Reconcile confirmed outcome</summary>
          <EditForm label="Record reconciled outcome" save={async values => {
            const status = field(values, 'status') === 'given' ? 'given' : 'not_given'
            await store.reconcileDose(dose.id, status, field(values, 'reason'))
            refresh()
          }}>
            <label>Confirmed outcome<select name="status" required defaultValue="">
              <option value="" disabled>Choose outcome</option><option value="given">Given</option><option value="not_given">Not given</option>
            </select></label>
            <label>Reason and confirmation<textarea name="reason" required /></label>
          </EditForm>
        </details>}
    </div>
    <span className={`status ${dose.status}`}>{doseLabels[dose.status]}</span>
  </li>
}

export function Medicines({ patient, store, data, refresh }: { patient: Patient; store: CareStore; data: CareData; refresh: () => void }) {
  const [date, setDate] = useState(kolkataDate)
  const owner = patient.membership.role === 'owner'
  useAutoPrepareDoses(store, patient, date, refresh, data.schedules.length)
  const doses = data.doses.filter(dose => kolkataDate(new Date(dose.scheduled_at)) === date)
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))
  const givenCount = doses.filter(dose => dose.status === 'given').length
  return <>
    <section className="card">
      <h2>Medication doses</h2>
      <label>Care date<input type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
      {doses.length > 0 && <div className="dose-summary" role="status">
        <progress aria-label="Doses given" max={doses.length} value={givenCount} />
        <span>{givenCount} of {doses.length} given</span>
      </div>}
      {doses.length === 0 && <p>No medication doses are scheduled for this date.</p>}
      <ul className="rows">{doses.map(dose => <Dose key={dose.id} dose={dose}
        schedule={data.schedules.find(schedule => schedule.id === dose.schedule_id)}
        patient={patient} store={store} refresh={refresh} />)}</ul>
    </section>
    <section className="card">
      <h2>Medication plans</h2>
      {data.schedules.length === 0 && <p>No medication plans have been added.</p>}
      {data.schedules.map(schedule => <details className="record" key={schedule.id}>
        <summary><strong>{schedule.name}</strong><span>{schedule.dose} · {schedule.route} · {schedule.schedule_type}</span></summary>
        <p>{schedule.archived_at ? 'Archived' : schedule.verified_at ? 'Confirmed' : 'Draft'} · Starts {schedule.starts_on}</p>
        {schedule.times_local.length > 0 && <p>{schedule.times_local.map(time => time.slice(0, 5)).join(', ')} · {schedule.timezone}</p>}
        {schedule.instructions && <details><summary>Prescriber instructions</summary><p>{displayInstructions(schedule.instructions)}</p></details>}
        {owner && !schedule.archived_at && <SavedTextEditor store={store} patient={patient}
          entity="medication_schedules" id={schedule.id} refresh={refresh}
          fields={[
            { key: 'name', label: 'Medicine name', value: schedule.name, required: true },
            { key: 'dose', label: 'Prescribed dose and unit', value: schedule.dose, required: true },
            { key: 'route', label: 'Prescribed route', value: schedule.route, required: true },
            { key: 'instructions', label: 'Prescriber instructions', value: schedule.instructions, multiline: true },
          ]}
          replacement={schedule.verified_at ? async values => store.add('medication_schedules', patient.id, {
            name: values.name ?? schedule.name, dose: values.dose ?? schedule.dose, route: values.route ?? schedule.route,
            instructions: values.instructions, record_id: schedule.record_id, schedule_type: schedule.schedule_type, times_local: schedule.times_local,
            timezone: schedule.timezone, starts_on: schedule.starts_on, ends_on: schedule.ends_on,
          }) : undefined} />}
        {owner && !schedule.archived_at && !schedule.verified_at && <details>
          <summary>Confirm medication plan</summary>
          <EditForm label="Confirm plan" save={async values => {
            await store.confirmMedicationDraft(patient.id, schedule, field(values, 'start'), optional(values, 'end'))
            refresh()
          }}>
            <p>Review the medicine, dose, route, times, and any stop date against the current prescription.</p>
            <div className="form-row"><label>Confirmed start date<input type="date" name="start" required /></label>
              <label>Confirmed end date<input type="date" name="end" /></label></div>
            <label className="check"><input type="checkbox" required /> The treating clinician confirmed this plan and these dates</label>
          </EditForm>
        </details>}
        {owner && !schedule.archived_at && schedule.verified_at && schedule.schedule_type === 'fixed' && schedule.timezone === 'Asia/Kolkata' &&
          <EditForm label="Prepare doses for date" save={async () => {
            if (!date || date < schedule.starts_on || (schedule.ends_on && date > schedule.ends_on)) throw new Error('Select a date within the plan’s dates.')
            try {
              for (const time of new Set(schedule.times_local)) {
                await store.createDose(schedule.id, new Date(`${date}T${time}+05:30`).toISOString())
              }
            } finally { refresh() }
          }}><p>Prepare the recorded schedule times for {date || 'the selected date'}.</p></EditForm>}
          {!schedule.archived_at && <ArchiveForm store={store} patient={patient} entity="medication_schedule" id={schedule.id} refresh={refresh} />}
      </details>)}
    </section>
    {owner && <details className="card"><summary>Add a medication plan</summary>
      <EditForm label="Save medication plan" save={async values => {
        const type = field(values, 'type') as Tables['medication_schedules']['schedule_type']
        const times = field(values, 'times').split(',').map(time => time.trim()).filter(Boolean)
        if (type === 'fixed' && (!times.length || times.some(time => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)))) {
          throw new Error('Enter one or more 24-hour times in HH:MM format.')
        }
        const verified = values.has('verified')
        if (verified && data.schedules.some(plan => plan.name.trim().toLowerCase() === field(values, 'name').toLowerCase() &&
          !plan.archived_at && plan.verified_at && (!plan.ends_on || plan.ends_on >= field(values, 'start')) &&
          (!optional(values, 'end') || plan.starts_on <= field(values, 'end')))) {
          throw new Error('This medicine already has a confirmed plan for those dates. Review the existing plan first.')
        }
        await store.add('medication_schedules', patient.id, {
          name: field(values, 'name'), dose: field(values, 'dose'), route: field(values, 'route'),
          schedule_type: type, times_local: type === 'fixed' ? [...new Set(times)] : [],
          starts_on: field(values, 'start'), ends_on: optional(values, 'end'), timezone: 'Asia/Kolkata',
          instructions: optional(values, 'instructions'),
          verified_at: verified ? new Date().toISOString() : null,
          verified_by: verified ? patient.membership.user_id : null,
        })
        refresh()
      }}>
        <label>Medicine name<input name="name" required /></label>
        <div className="form-row"><label>Prescribed dose and unit<input name="dose" required /></label><label>Prescribed route<input name="route" required /></label></div>
        <label>Schedule type<select name="type"><option value="fixed">Fixed times</option><option value="conditional">Conditional</option><option value="sos">As needed (SOS)</option></select></label>
        <label>Fixed times (IST, comma-separated)<input name="times" placeholder="08:00, 20:00" /></label>
        <div className="form-row"><label>Starts on<input name="start" type="date" defaultValue={kolkataDate()} required /></label><label>Ends on<input name="end" type="date" /></label></div>
        <label>Prescriber instructions<textarea name="instructions" /></label>
        <label className="check"><input type="checkbox" name="verified" /> I verified this plan against the treating clinician’s instructions</label>
      </EditForm>
    </details>}
  </>
}
