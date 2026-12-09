import { lazy, Suspense, useEffect, useState } from 'react'
import { CircleUserRound } from 'lucide-react'
import type { CareStore, Patient } from './care'
import { CreatePatient, PatientProfile } from './PatientProfile'
import { Dashboard } from './Dashboard'
import { Records } from './Records'
import { Medicines } from './Medicines'
import { Diet } from './Diet'
import { Appointments, Updates } from './Updates'
import { Ledger } from '../finance/Ledger'
import { CalendarDraft } from '../sharing/CalendarDraft'
import { loadCare, type CareData } from './workspace'

const PatientTransferPanel = lazy(() => import('../transfer/PatientTransferPanel'))

export type Page = 'Home' | 'Records' | 'Care' | 'Expenses' | 'More'
const tabs = ['Medicines', 'Feeding', 'Vitals and handover', 'Appointments'] as const
type Tab = typeof tabs[number]

function PatientPages({ store, patient, page, tab, setTab, openCare }: {
  store: CareStore; patient: Patient; page: Page; tab: Tab; setTab: (tab: Tab) => void; openCare: (tab: Tab) => void
}) {
  const [data, setData] = useState<CareData>()
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const refresh = () => setRevision(current => current + 1)
  const finance = patient.membership.finance_access || patient.membership.role === 'owner'

  useEffect(() => {
    let active = true
    function update() {
      loadCare(store, patient.id, finance).then(result => {
        if (active) { setData(result); setError(false) }
      }, () => {
        if (active) { setData(undefined); setError(true) }
      })
    }
    update()
    window.addEventListener('focus', update)
    return () => { active = false; window.removeEventListener('focus', update) }
  }, [store, patient.id, finance, revision])

  if (error) return <section className="card"><p className="error" role="alert">Patient data could not be loaded. Check your connection and access.</p>
    <button className="secondary" onClick={refresh}>Retry</button></section>
  if (!data) return <p role="status">Loading patient data…</p>
  const props = { store, patient, data, refresh }

  if (page === 'Home') return <Dashboard {...props} openCare={openCare} />
  if (page === 'Records') return <Records {...props} />
  if (page === 'Expenses') return <Ledger {...props} />
  return <>
    <div className="tabs" role="group" aria-label="Care sections">
      {tabs.map(item => <button key={item} className="secondary" aria-pressed={tab === item} onClick={() => setTab(item)}>{item}</button>)}
    </div>
    {tab === 'Medicines' && <Medicines {...props} />}
    {tab === 'Feeding' && <Diet {...props} />}
    {tab === 'Vitals and handover' && <Updates {...props} />}
    {tab === 'Appointments' && <><Appointments {...props} /><CalendarDraft /></>}
  </>
}

export function Workspace({ store, userId, page, go }: { store: CareStore; userId: string; page: Page; go: (page: Page) => void }) {
  const [patients, setPatients] = useState<Patient[]>()
  const [selected, setSelected] = useState('')
  const [tab, setTab] = useState<Tab>('Medicines')
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState(false)
  const refresh = () => setRevision(current => current + 1)

  useEffect(() => {
    let active = true
    function update() {
      store.patients(userId).then(rows => {
        if (active) { setPatients(rows); setError(false) }
      }, () => {
        if (active) { setError(true); setPatients(undefined) }
      })
    }
    update()
    window.addEventListener('focus', update)
    return () => { active = false; window.removeEventListener('focus', update) }
  }, [store, userId, revision])

  if (error) return <section className="card"><p className="error" role="alert">Could not load your patient list.</p>
    <button className="secondary" onClick={refresh}>Retry</button></section>
  if (!patients) return <p role="status">Loading your patients…</p>
  const current = patients.find(patient => patient.id === selected) ?? patients[0]
  return <>
    {current ? <>
      <section className="card patient-picker">
        <div className="section-icon"><CircleUserRound size={24} aria-hidden="true" /></div>
        <h2 className="patient-name">{current.name}</h2>
        <span className="status">Your access: <span className="role-label">{current.membership.role}</span></span>
        {patients.length > 1 && <label className="patient-switch">Patient<select value={current.id} onChange={event => setSelected(event.target.value)}>
          {patients.map(patient => <option key={patient.id} value={patient.id}>{patient.name}</option>)}
        </select></label>}
      </section>
      {page === 'More'
        ? <>
          <PatientProfile key={current.id} store={store} patient={current} refresh={refresh} />
          {current.membership.role === 'owner' && import.meta.env.VITE_ENABLE_PATIENT_TRANSFER === 'true' &&
            <Suspense fallback={<p role="status">Loading patient transfer…</p>}>
              <PatientTransferPanel key={current.id} store={store} patient={current} refresh={refresh} />
            </Suspense>}
        </>
        : <PatientPages key={`${current.id}-${current.membership.role}-${current.membership.finance_access}`}
          store={store} patient={current} page={page} tab={tab} setTab={setTab} openCare={next => { setTab(next); go('Care') }} />}
    </> : <section className="card"><h2>No patients yet</h2><p>Create a patient profile or ask the patient owner to add your caregiver account.</p></section>}
    {(!current || page === 'More') && <CreatePatient store={store} created={id => { setSelected(id); refresh() }} />}
  </>
}
