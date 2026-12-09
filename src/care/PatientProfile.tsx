import { InviteCaregiver } from './InviteCaregiver'
import { useEffect, useState } from 'react'
import type { CareStore, Member, Patient } from './care'
import { EditForm, field, optional, useOperation } from './forms'

export function CreatePatient({ store, created }: { store: CareStore; created: (id: string) => void }) {
  return <details className="card">
    <summary>Add patient</summary>
    <EditForm label="Create patient" save={async data => {
      const name = field(data, 'name')
      if (!name) throw new Error('Enter a patient name.')
      created(await store.createPatient(name, optional(data, 'date_of_birth')))
    }}>
      <label>Patient name<input name="name" required maxLength={140} /></label>
      <label>Date of birth<input name="date_of_birth" type="date" /></label>
    </EditForm>
  </details>
}

function ClearProfileField({ name, label, value, multiline }: {
  name: string; label: string; value: string | null; multiline?: boolean
}) {
  const [text, setText] = useState(value ?? '')
  return <div className="saved-field">
    <label>{label}{multiline
      ? <textarea name={name} value={text} onChange={event => setText(event.target.value)} />
      : <input name={name} value={text} onChange={event => setText(event.target.value)} />}
    </label>
    <button className="secondary" type="button" disabled={!text} onClick={() => setText('')}>Clear {label.toLowerCase()}</button>
  </div>
}

export function PatientProfile({ store, patient, refresh }: { store: CareStore; patient: Patient; refresh: () => void }) {
  const [members, setMembers] = useState<Member[]>([])
  const [revision, setRevision] = useState(0)
  const [memberError, setMemberError] = useState(false)
  const revoke = useOperation()
  const owner = patient.membership.role === 'owner'

  useEffect(() => {
    if (!owner) return
    let active = true
    store.members(patient.id).then(rows => {
      if (active) { setMembers(rows); setMemberError(false) }
    }, () => { if (active) setMemberError(true) })
    return () => { active = false }
  }, [owner, patient.id, store, revision])

  return <>
    <section className="card">
      <h2>Patient profile</h2>
      {owner ? <EditForm label="Save profile" save={async data => {
        await store.updatePatient(patient.id, {
          name: field(data, 'name'), date_of_birth: optional(data, 'date_of_birth'),
          conditions: optional(data, 'conditions'), allergies: optional(data, 'allergies'), emergency_contact: optional(data, 'emergency_contact'),
        })
        refresh()
      }}>
        <label>Patient name<input name="name" defaultValue={patient.name} required maxLength={140} /></label>
        <label>Date of birth<input name="date_of_birth" type="date" defaultValue={patient.date_of_birth ?? ''} /></label>
        <ClearProfileField key={JSON.stringify(['conditions', patient.conditions])} name="conditions" label="Conditions" value={patient.conditions} multiline />
        <ClearProfileField key={JSON.stringify(['allergies', patient.allergies])} name="allergies" label="Allergies" value={patient.allergies} multiline />
        <ClearProfileField key={JSON.stringify(['contact', patient.emergency_contact])} name="emergency_contact" label="Emergency contact" value={patient.emergency_contact} />
      </EditForm> : <dl>
        <div><dt>Name</dt><dd>{patient.name}</dd></div>
        <div><dt>Date of birth</dt><dd>{patient.date_of_birth ?? '—'}</dd></div>
        <div><dt>Conditions</dt><dd>{patient.conditions ?? '—'}</dd></div>
        <div><dt>Allergies</dt><dd>{patient.allergies ?? '—'}</dd></div>
        <div><dt>Emergency contact</dt><dd>{patient.emergency_contact ?? '—'}</dd></div>
      </dl>}
    </section>
    {owner && <section className="card">
      <h2>Caregiver access</h2>
      <InviteCaregiver key={patient.id} patient={patient} store={store} />
      <p>Use an existing user ID to grant or update access directly.</p>
      {memberError && <p role="alert" className="error">Caregiver access list could not be loaded.</p>}
      {revoke.error && <p role="alert" className="error">{revoke.error}</p>}
      <ul className="rows">{members.map(member => <li key={member.user_id}>
        <div><strong>{member.role}</strong><p>{member.user_id}</p>{member.finance_access && <p>Finance access</p>}</div>
        {member.role !== 'owner' && <button className="secondary" disabled={revoke.busy} onClick={() => {
          if (window.confirm('Revoke this user’s access to the patient?')) void revoke.run(async () => {
            await store.revokeMember(patient.id, member.user_id)
            setRevision(current => current + 1)
          })
        }}>Revoke</button>}
      </li>)}</ul>
      <EditForm label="Save caregiver access" save={async data => {
        await store.setMember(patient.id, field(data, 'user'), field(data, 'role') === 'viewer' ? 'viewer' : 'caregiver', data.has('finance'))
        setRevision(current => current + 1)
      }}>
        <label>Supabase user ID<input name="user" pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}" required /></label>
        <label>Role<select name="role"><option value="caregiver">Caregiver</option><option value="viewer">Viewer</option></select></label>
        <label className="check"><input type="checkbox" name="finance" /> Allow expense access</label>
      </EditForm>
    </section>}
  </>
}
