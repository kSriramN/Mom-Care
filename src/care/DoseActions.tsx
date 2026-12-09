import { useEffect, useState } from 'react'
import type { CareStore, Patient, Tables } from './care'
import { kolkataTime, useOperation } from './forms'

export const doseLabels = {
  pending: 'Pending', claimed: 'Claimed', given: 'Given', not_given: 'Not given', uncertain: 'Uncertain',
}

/** Creates the day's doses from confirmed plans so caregivers can tick them without waiting for the owner. */
export function useAutoPrepareDoses(store: CareStore, patient: Patient, date: string, refresh: () => void, planCount: number) {
  const role = patient.membership.role
  useEffect(() => {
    if (role === 'viewer' || !date) return
    let active = true
    void store.prepareDoses(patient.id, date).then(created => { if (active && created > 0) refresh() }, () => undefined)
    return () => { active = false }
    // refresh is intentionally excluded: it only bumps a counter and would retrigger this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, patient.id, role, date, planCount])
}

export function DoseActions({ dose, schedule, patient, store, refresh }: {
  dose: Tables['dose_occurrences']
  schedule?: Tables['medication_schedules']
  patient: Patient
  store: CareStore
  refresh: () => void
}) {
  const operation = useOperation('Dose could not be updated. Refresh and check its current status.')
  const [confirming, setConfirming] = useState(false)
  const writer = patient.membership.role !== 'viewer'
  const confirmedPlan = !!schedule?.verified_at && !schedule.archived_at
  const canGive = writer && dose.status === 'pending' && confirmedPlan
  const canFinish = writer && dose.status === 'claimed' && dose.claimed_by === patient.membership.user_id
  const canTick = canGive || canFinish
  const given = dose.status === 'given'

  return <div className="dose-actions">
    {(canTick || given) && <label className={`tick${given ? ' done' : ''}`}>
      <input type="checkbox" checked={given} disabled={given || !canTick || operation.busy}
        onChange={() => setConfirming(true)} />
      <span>Dose given</span>
      {operation.busy && <span role="status">Saving…</span>}
    </label>}
    {confirming && canTick && <div className="confirm-row" role="group" aria-label="Confirm dose given">
      <p>Mark {schedule?.name ?? 'this medicine'} at {kolkataTime(dose.scheduled_at)} as given?</p>
      <div className="button-row">
        <button type="button" className="primary" disabled={operation.busy} onClick={() => void operation.run(async () => {
          try {
            if (canFinish) await store.finishDose(dose.id, 'given', null)
            else await store.giveDose(dose.id)
          } finally { setConfirming(false); refresh() }
        })}>Yes, mark given</button>
        <button type="button" className="secondary" disabled={operation.busy} onClick={() => setConfirming(false)}>Cancel</button>
      </div>
    </div>}
    {canGive && !confirming && <button type="button" className="secondary" disabled={operation.busy} onClick={() => void operation.run(async () => {
      try { await store.claimDose(dose.id) } finally { refresh() }
    })}>Claim dose</button>}
    {operation.error && <p className="error" role="alert">{operation.error}</p>}
  </div>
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
