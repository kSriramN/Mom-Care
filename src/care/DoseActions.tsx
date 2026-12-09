import type { CareStore, Patient, Tables } from './care'
import { useOperation } from './forms'

export const doseLabels = {
  pending: 'Pending', claimed: 'Claimed', given: 'Given', not_given: 'Not given', uncertain: 'Uncertain',
}

export function DoseActions({ dose, schedule, patient, store, refresh }: {
  dose: Tables['dose_occurrences']
  schedule?: Tables['medication_schedules']
  patient: Patient
  store: CareStore
  refresh: () => void
}) {
  const operation = useOperation('Dose could not be updated. Refresh and check its current status.')
  const writer = patient.membership.role !== 'viewer'
  const canClaim = writer && dose.status === 'pending' && schedule?.verified_at && !schedule.archived_at
  const canFinish = writer && dose.status === 'claimed' && dose.claimed_by === patient.membership.user_id

  return <>
    {canClaim && <button className="secondary" disabled={operation.busy} onClick={() => void operation.run(async () => {
      try { await store.claimDose(dose.id) } finally { refresh() }
    })}>Claim dose</button>}
    {(canFinish || dose.status === 'given') && <label className="check">
      <input type="checkbox" checked={dose.status === 'given'} disabled={operation.busy || !canFinish}
        onChange={() => void operation.run(async () => {
          try { await store.finishDose(dose.id, 'given', null) } finally { refresh() }
        })} /> Dose given {operation.busy && canFinish && <span role="status">Saving…</span>}
    </label>}
    {operation.error && <p className="error" role="alert">{operation.error}</p>}
  </>
}

export function PrepareDose({ schedule, instant, store, refresh }: {
  schedule: Tables['medication_schedules']; instant: string; store: CareStore; refresh: () => void
}) {
  const operation = useOperation('Could not prepare this dose. Check the plan dates and try again.')
  return <>
    <button className="secondary" disabled={operation.busy} onClick={() => void operation.run(async () => {
      try { await store.createDose(schedule.id, instant) } finally { refresh() }
    })}>Prepare dose</button>
    {operation.error && <p className="error" role="alert">{operation.error}</p>}
  </>
}
