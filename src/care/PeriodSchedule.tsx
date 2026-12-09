import { DoseActions, PrepareDose, doseLabels, useAutoPrepareDoses } from './DoseActions'
import type { CareStore, Patient } from './care'
import { groupVitalReadings } from './bloodPressure'
import { useEffect, useState } from 'react'
import { dayPeriods, periodForInstant, periodForLocalTime, type DayPeriod } from './dayPeriods'
import { kolkataDate, kolkataTime, localInstant } from './forms'
import type { CareData } from './workspace'

export function PeriodSchedule({ data, patient, store, refresh, openCare }: {
  data: CareData
  patient: Patient
  store: CareStore
  refresh: () => void
  openCare: (tab: 'Medicines' | 'Feeding' | 'Vitals and handover' | 'Appointments') => void
}) {
  const [now, setNow] = useState(() => new Date())
  const [selected, setSelected] = useState<DayPeriod>()
  useEffect(() => {
    const update = () => setNow(new Date())
    const timer = window.setInterval(update, 30000)
    window.addEventListener('focus', update)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update) }
  }, [])
  const period = selected ?? periodForInstant(now)
  const date = kolkataDate(now)
  useAutoPrepareDoses(store, patient, date, refresh, data.schedules.length)
  const belongs = (instant: string) => {
    const time = new Date(instant)
    return kolkataDate(time) === date && periodForInstant(time) === period
  }
  const doses = data.doses.filter(dose => belongs(dose.scheduled_at))
    .sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at))
  const plans = data.plans.filter(plan => !plan.archived_at && periodForLocalTime(plan.scheduled_time) === period)
    .sort((a, b) => a.scheduled_time.localeCompare(b.scheduled_time))
  const appointments = data.appointments.filter(item => belongs(item.starts_at))
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
  const schedules = new Map(data.schedules.map(item => [item.id, item]))
  const prepared = new Set(doses.map(dose => `${dose.schedule_id}:${Date.parse(dose.scheduled_at)}`))
  const feedingLogs = new Set(data.feeds.filter(feed => belongs(feed.scheduled_at)).map(feed => feed.plan_id))
  const unprepared = data.schedules.flatMap(schedule => {
    if (schedule.archived_at || schedule.schedule_type !== 'fixed' || schedule.timezone !== 'Asia/Kolkata' ||
      schedule.starts_on > date || (schedule.ends_on && schedule.ends_on < date)) return []
    return schedule.times_local.filter(time => periodForLocalTime(time) === period).map(time => ({
      schedule, instant: localInstant(`${date}T${time}`),
    })).filter(({ instant }) => !prepared.has(`${schedule.id}:${Date.parse(instant)}`))
  })
  const medicines = [
    ...doses.map(dose => ({ id: dose.id, dose, instant: dose.scheduled_at, schedule: schedules.get(dose.schedule_id), status: doseLabels[dose.status] })),
    ...unprepared.map(({ schedule, instant }) => ({
      id: `${schedule.id}:${instant}`, dose: undefined, instant, schedule, status: schedule.verified_at ? 'Not prepared' : 'Draft',
    })),
  ].sort((a, b) => Date.parse(a.instant) - Date.parse(b.instant))

  const completedVitals = groupVitalReadings(data.vitals.filter(vital => belongs(vital.measured_at))).length
  const handovers = data.observations.filter(note => belongs(note.created_at)).length

  return <section className="card">
    <h2>Today’s schedule</h2>
    <div className="tabs" role="group" aria-label="Time of day">
      {dayPeriods.map(item => <button type="button" className="secondary" key={item}
        aria-pressed={period === item} onClick={() => setSelected(item)}>{item}</button>)}
    </div>
    <p>{period === 'Morning' ? 'Before 12:00' : period === 'Lunch' ? '12:00–16:59' : '17:00 onward'} · India Standard Time</p>
    <div className="period-section">
      <h3>Medicines</h3>
      {medicines.length ? <ul className="rows">{medicines.map(({ id, dose, instant, schedule, status }) => <li key={id}>
        <div><strong>{kolkataTime(instant)} · {schedule?.name ?? 'Medication dose'}</strong>
          {schedule && <p>{schedule.dose} · {schedule.route}</p>}
          {dose && <DoseActions dose={dose} schedule={schedule} patient={patient} store={store} refresh={refresh} />}
          {!dose && schedule?.verified_at && patient.membership.role === 'owner' &&
            <PrepareDose schedule={schedule} instant={instant} store={store} refresh={refresh} />}
        </div>
        <span className="status">{status}</span>
      </li>)}</ul> : <p>No fixed-time medicines in this period.</p>}
      <button type="button" className="secondary" onClick={() => openCare('Medicines')}>Open medication tracking</button>
    </div>
    <div className="period-section">
      <h3>Feeding</h3>
      {plans.length ? <ul className="rows">{plans.map(plan => <li key={plan.id}>
        <div><strong>{kolkataTime(localInstant(`${date}T${plan.scheduled_time}`))} · {plan.description}</strong>
          {plan.quantity_ml !== null && <p>{plan.quantity_ml} mL</p>}</div>
        <span className="status">{feedingLogs.has(plan.id) ? 'Logged' : plan.verified_at ? 'Scheduled' : 'Draft'}</span>
      </li>)}</ul> : <p>No feeding plans in this period.</p>}
      <button type="button" className="secondary" onClick={() => openCare('Feeding')}>View feeding details</button>
    </div>
    <div className="period-section">
      <h3>Appointments</h3>
      {appointments.length ? <ul className="rows">{appointments.map(item => <li key={item.id}>
        <div><strong>{kolkataTime(item.starts_at)} · {item.title}</strong>
          {item.location && <p>{item.location}</p>}</div>
      </li>)}</ul> : <p>No appointments in this period.</p>}
    </div>
    <div className="period-section">
      <h3>Vitals and handover</h3>
      <p>{completedVitals} vital readings and {handovers} handover notes logged in this period.</p>
      <button type="button" className="secondary" onClick={() => openCare('Vitals and handover')}>Open vitals and handover</button>
    </div>
  </section>
}
