import { useState, type FormEvent } from 'react'
import { calendarDraft, type CalendarEvent } from './links'

export function CalendarDraft() {
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    try {
      setDraft(calendarDraft(data.get('event') as CalendarEvent, String(data.get('start')), String(data.get('end'))))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The calendar draft could not be prepared.')
    }
  }

  return <section className="card">
    <h2>Google Calendar draft</h2>
    <p>Enter times in India Standard Time. Review the event and save it in Google Calendar.</p>
    <form onSubmit={prepare} onChange={() => { setDraft(''); setError('') }}>
      <label>Event type <select name="event"><option>Doctor appointment</option><option>Medicine reminder</option></select></label>
      <div className="form-row">
        <label>Starts <input name="start" type="datetime-local" required /></label>
        <label>Ends <input name="end" type="datetime-local" required /></label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary">Prepare calendar draft</button>
      {draft && <a className="primary" href={draft} target="_blank" rel="noreferrer">Open in Google Calendar</a>}
    </form>
  </section>
}
