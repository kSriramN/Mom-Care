import type { CareStore, Patient } from './care'
import { groupVitalReadings } from './bloodPressure'
import { PeriodSchedule } from './PeriodSchedule'
import { Activity, CalendarDays, Clock, Pill, Utensils } from 'lucide-react'
import { kolkataDate, kolkataTime, localInstant } from './forms'
import type { CareData } from './workspace'

export function Dashboard({ data, patient, store, refresh, openCare }: { data: CareData; patient: Patient; store: CareStore; refresh: () => void; openCare: (tab: 'Medicines' | 'Feeding' | 'Vitals and handover' | 'Appointments') => void }) {
  const now = new Date()
  const today = kolkataDate(now)
  const todayDoses = data.doses.filter(dose => kolkataDate(new Date(dose.scheduled_at)) === today)
  const given = todayDoses.filter(dose => dose.status === 'given').length
  const plans = data.plans.filter(plan => plan.verified_at && !plan.archived_at)
  const todayFeeds = new Set(data.feeds.filter(feed => kolkataDate(new Date(feed.scheduled_at)) === today).map(feed => feed.plan_id))
  const fed = plans.filter(plan => todayFeeds.has(plan.id)).length
  const vitalCount = groupVitalReadings(data.vitals.filter(vital => kolkataDate(new Date(vital.measured_at)) === today)).length
  const total = plans.length + todayDoses.length
  const latest = data.observations.slice(0, 3)
  const appointment = data.appointments.filter(item => new Date(item.starts_at) >= now).at(-1)
  const next = [
    ...todayDoses.filter(dose => dose.status === 'pending' &&
      data.schedules.some(plan => plan.id === dose.schedule_id && plan.verified_at && !plan.archived_at)).map(dose => ({
      time: dose.scheduled_at, name: data.schedules.find(plan => plan.id === dose.schedule_id)?.name ?? 'Medication dose', tab: 'Medicines' as const,
    })),
    ...plans.filter(plan => !todayFeeds.has(plan.id)).map(plan => ({
      time: localInstant(`${today}T${plan.scheduled_time}`), name: plan.description, tab: 'Feeding' as const,
    })),
  ].filter(item => new Date(item.time) >= now).sort((a, b) => a.time.localeCompare(b.time))[0]
  return <>
    <PeriodSchedule data={data} patient={patient} store={store} refresh={refresh} openCare={openCare} />
    <section className="card">
      <h2>Today’s care progress</h2>
      <p>{given + fed} of {total} scheduled care items completed</p>
      {total > 0 && <progress aria-label="Today’s care progress" max={total} value={given + fed} />}
      <div className="metric-grid">
        <button onClick={() => openCare('Medicines')}><Pill aria-hidden="true" /><strong>Medicines</strong><span>{given}/{todayDoses.length} given</span></button>
        <button onClick={() => openCare('Feeding')}><Utensils aria-hidden="true" /><strong>Feeding</strong><span>{fed}/{plans.length} logged</span></button>
        <button onClick={() => openCare('Vitals and handover')}><Activity aria-hidden="true" /><strong>Vitals</strong><span>{vitalCount} logged</span></button>
      </div>
    </section>
    <section className="card"><h2><Clock size={20} aria-hidden="true" /> Next task</h2>
      {next ? <button className="secondary" onClick={() => openCare(next.tab)}>{kolkataTime(next.time)} · {next.name}</button> : <p>No upcoming task is listed today.</p>}
    </section>
    <section className="card"><h2><CalendarDays size={20} aria-hidden="true" /> Upcoming appointment</h2>
      {appointment ? <button className="secondary" onClick={() => openCare('Appointments')}>
        {appointment.title} · {kolkataDate(new Date(appointment.starts_at))} {kolkataTime(appointment.starts_at)}
      </button> : <p>No upcoming appointment is listed.</p>}
    </section>
    <section className="card"><h2>Latest handover</h2>
      {latest.length ? <ul className="rows">{latest.map(item => <li className="stack" key={item.id}>
        <p>{item.notes}</p><small>{kolkataDate(new Date(item.created_at))} {kolkataTime(item.created_at)}</small>
      </li>)}</ul> : <p>No handover notes have been logged.</p>}
    </section>
  </>
}
