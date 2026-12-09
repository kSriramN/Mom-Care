import { displayInstructions } from './displayInstructions'
import { SavedTextEditor } from './SavedTextEditor'
import { ArchiveForm } from './ArchiveForm'
import { useState } from 'react'
import type { CareStore, Patient } from './care'
import { EditForm, field, kolkataDate, kolkataTime, localInstant, optional, quantity } from './forms'
import type { CareData } from './workspace'

export function Diet({ patient, store, data, refresh }: { patient: Patient; store: CareStore; data: CareData; refresh: () => void }) {
  const [date, setDate] = useState(kolkataDate)
  const plans = data.plans.filter(plan => !plan.archived_at).sort((a, b) => a.scheduled_time.localeCompare(b.scheduled_time))
  return <>
    <section className="card">
      <h2>Diet and feeding</h2>
      <label>Care date<input type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
      {plans.length === 0 && <p>No feeding plans have been added.</p>}
      {plans.map(plan => {
        const log = data.feeds.find(feed => feed.plan_id === plan.id && kolkataDate(new Date(feed.scheduled_at)) === date)
        return <details className="record" key={plan.id}>
          <summary><strong>{plan.description}</strong><span>{plan.scheduled_time.slice(0, 5)} IST · {log ? 'Logged' : plan.verified_at ? 'Confirmed' : 'Draft'}</span></summary>
          <p>Planned quantity {plan.quantity_ml ?? '—'} mL</p>
          {plan.instructions && <p>{displayInstructions(plan.instructions)}</p>}
          {log && <p>{kolkataTime(log.scheduled_at)} · Actual {log.actual_ml ?? '—'} mL · Flush {log.flush_ml ?? '—'} mL {log.notes && `· ${log.notes}`}</p>}
          {patient.membership.role === 'owner' && <SavedTextEditor store={store} patient={patient}
            entity="diet_plans" id={plan.id} refresh={refresh}
            fields={[
              { key: 'description', label: 'Feeding description', value: plan.description, required: true },
              { key: 'instructions', label: 'Feeding instructions', value: plan.instructions, multiline: true },
            ]}
            replacement={plan.verified_at ? async values => store.add('diet_plans', patient.id, {
              description: values.description ?? plan.description, instructions: values.instructions,
              quantity_ml: plan.quantity_ml, scheduled_time: plan.scheduled_time,
            }) : undefined} />}
          {log && <SavedTextEditor store={store} patient={patient} entity="feed_logs" id={log.id} author={log.created_by}
            refresh={refresh} fields={[{ key: 'notes', label: 'Feeding log note', value: log.notes, multiline: true }]} />}
          {!log && plan.verified_at && date && patient.membership.role !== 'viewer' && <EditForm label="Log feeding" save={async values => {
            await store.add('feed_logs', patient.id, {
              plan_id: plan.id, scheduled_at: localInstant(`${date}T${plan.scheduled_time}`),
              actual_ml: quantity(values, 'actual'), flush_ml: quantity(values, 'flush'), notes: optional(values, 'notes'),
            })
            refresh()
          }}>
            <div className="form-row"><label>Actual amount (mL)<input name="actual" type="number" min="0" step="any" required /></label>
              <label>Flush (mL)<input name="flush" type="number" min="0" step="any" /></label></div>
            <label>Tolerance and observations<textarea name="notes" /></label>
          </EditForm>}
          <ArchiveForm store={store} patient={patient} entity="diet_plan" id={plan.id} refresh={refresh} />
        </details>
      })}
    </section>
    {patient.membership.role === 'owner' && <details className="card"><summary>Add feeding plan</summary>
      <EditForm label="Save feeding plan" save={async values => {
        await store.add('diet_plans', patient.id, {
          description: field(values, 'description'), quantity_ml: quantity(values, 'quantity'),
          scheduled_time: field(values, 'time'), instructions: optional(values, 'instructions'),
          verified_at: values.has('verified') ? new Date().toISOString() : null,
        })
        refresh()
      }}>
        <label>Feeding description<input name="description" required /></label>
        <div className="form-row"><label>Scheduled time (IST)<input type="time" name="time" required /></label>
          <label>Quantity (mL)<input type="number" name="quantity" min="0.01" step="any" /></label></div>
        <label>Confirmed instructions<textarea name="instructions" /></label>
        <label className="check"><input type="checkbox" name="verified" /> The treating team confirmed this plan</label>
      </EditForm>
    </details>}
  </>
}
