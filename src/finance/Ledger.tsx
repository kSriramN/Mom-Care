import { SavedTextEditor } from '../care/SavedTextEditor'
import { useEffect, useRef, useState } from 'react'
import type { CareStore, Patient, Tables } from '../care/care'
import { EditForm, field, optional, kolkataDate, useOperation } from '../care/forms'
import type { CareData } from '../care/workspace'
import { ShareExpenses } from './ShareExpenses'
import { formatPaise, parsePercentage, parseRupees, splitExpense, type SplitMethod } from './split'

export const financeWritesEnabled = import.meta.env.VITE_ENABLE_FINANCE_LEDGER === 'true'

function useRequestId() {
  const previous = useRef<{ payload: string; id: string } | null>(null)
  return {
    idFor(input: object) {
      const payload = JSON.stringify(input)
      if (previous.current?.payload !== payload) previous.current = { payload, id: crypto.randomUUID() }
      return previous.current.id
    },
    completed() { previous.current = null },
  }
}

function ExpenseForm({ patient, store, event, participants, refresh }: {
  patient: Patient; store: CareStore; event?: Tables['expense_events']; participants: Tables['expense_participants'][]; refresh: () => void
}) {
  const [method, setMethod] = useState<SplitMethod>('equal')
  const request = useRequestId()
  return <EditForm label="Record expense" save={async values => {
    const amount = parseRupees(field(values, 'amount'))
    if (amount <= 0) throw new Error('Enter a positive amount.')
    const shares = event ? splitExpense(amount, method, participants.map(person =>
      method === 'equal' ? 0 : (method === 'percentage' ? parsePercentage : parseRupees)(field(values, person.id)))) : []
    const input = {
      p_patient: patient.id, p_event: event?.id ?? null,
      p_title: field(values, 'title'), p_category: field(values, 'category'),
      p_amount: amount, p_paid_on: field(values, 'paid'), p_recurring: values.has('recurring'),
      p_payer_name: event ? null : field(values, 'payer'), p_payer: event ? field(values, 'payer') : null,
      p_participants: participants.map(person => person.id), p_shares: shares,
    }
    await store.recordExpense({ ...input, p_request: request.idFor(input) })
    request.completed()
    refresh()
  }}>
    <div className="form-row"><label>What was it for?<input name="title" required /></label><label>Category<input name="category" required /></label></div>
    <div className="form-row"><label>Amount (₹)<input name="amount" inputMode="decimal" required /></label>
      <label>Paid on<input name="paid" type="date" defaultValue={kolkataDate()} required /></label></div>
    <label className="check"><input type="checkbox" name="recurring" /> Flag as recurring</label>
    {event ? <>
      <label>Paid by<select name="payer" required>{participants.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
      <label>Split<select value={method} onChange={e => setMethod(e.target.value as SplitMethod)}>
        <option value="equal">Equal shares</option><option value="percentage">Percentage</option><option value="custom">Exact amounts</option>
      </select></label>
      {method !== 'equal' && <div className="form-row" key={method}>{participants.map(person =>
        <label key={person.id}>{person.name} ({method === 'percentage' ? '%' : '₹'})<input name={person.id} inputMode="decimal" required /></label>)}</div>}
    </> : <label>Payer<input name="payer" required /></label>}
  </EditForm>
}

function ExpenseChanges({ expense, patient, store, participants, refresh }: {
  expense: Tables['expenses']; patient: Patient; store: CareStore; participants: Tables['expense_participants'][]; refresh: () => void
}) {
  const [method, setMethod] = useState<SplitMethod>('equal')
  const owner = patient.membership.role === 'owner'
  if (!owner && expense.created_by !== patient.membership.user_id) return null
  const shared = !!expense.event_id
  return <div className="expense-actions">
    <details><summary>Change amount or date</summary>
      <EditForm label="Save changes" save={async values => {
        const amount = parseRupees(field(values, 'amount'))
        if (amount <= 0) throw new Error('Enter a positive amount.')
        const shares = shared ? splitExpense(amount, method, participants.map(person =>
          method === 'equal' ? 0 : (method === 'percentage' ? parsePercentage : parseRupees)(field(values, person.id)))) : null
        await store.amendExpense({
          p_patient: patient.id, p_expense: expense.id, p_amount: amount, p_paid_on: field(values, 'paid'),
          p_payer: shared ? field(values, 'payer') : null, p_participants: shared ? participants.map(person => person.id) : null, p_shares: shares,
        })
        refresh()
      }}>
        <div className="form-row">
          <label>Amount (₹)<input name="amount" inputMode="decimal" defaultValue={(expense.amount_paise / 100).toFixed(2)} required /></label>
          <label>Paid on<input name="paid" type="date" defaultValue={expense.paid_on} required /></label>
        </div>
        {shared && <>
          <p>Choose who paid and how the new amount is split.</p>
          <label>Paid by<select name="payer" required defaultValue="">
            <option value="" disabled>Choose payer</option>
            {participants.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select></label>
          <label>Split<select value={method} onChange={event => setMethod(event.target.value as SplitMethod)}>
            <option value="equal">Equal shares</option><option value="percentage">Percentage</option><option value="custom">Exact amounts</option>
          </select></label>
          {method !== 'equal' && <div className="form-row" key={method}>{participants.map(person =>
            <label key={person.id}>{person.name} ({method === 'percentage' ? '%' : '₹'})<input name={person.id} inputMode="decimal" required /></label>)}</div>}
        </>}
      </EditForm>
    </details>
    <details><summary>Remove expense</summary>
      <p>The expense stops counting in totals and balances. A private history of the change is kept.</p>
      <EditForm label="Remove expense" save={async values => {
        await store.voidExpense(patient.id, expense.id, field(values, 'reason'))
        refresh()
      }}>
        <label>Reason for removing<textarea name="reason" required maxLength={2000} /></label>
      </EditForm>
    </details>
  </div>
}

function Entries({ expenses, patient, store, writable, refresh, participants = [] }: {
  expenses: Tables['expenses'][]; patient: Patient; store: CareStore; writable: boolean; refresh: () => void
  participants?: Tables['expense_participants'][]
}) {
  return expenses.length ? <ul className="rows">{expenses.map(expense => <li key={expense.id}>
    <div><strong>{expense.title}</strong><p>{expense.category} · {expense.paid_on}{expense.recurring && ' · Recurring'}</p>
      {expense.payer_name && <p>Paid by {expense.payer_name}</p>}
      {expense.notes && <p>{expense.notes}</p>}
      {writable && <SavedTextEditor store={store} patient={patient} entity="expenses" id={expense.id} author={expense.created_by}
        refresh={refresh} fields={[
          { key: 'title', label: 'Description', value: expense.title, required: true },
          { key: 'category', label: 'Category', value: expense.category, required: true },
          { key: 'notes', label: 'Expense note', value: expense.notes, multiline: true },
          ...(!expense.event_id ? [{ key: 'payer_name', label: 'Payer name', value: expense.payer_name ?? null }] : []),
        ]} />}
      {writable && <ExpenseChanges expense={expense} patient={patient} store={store} participants={participants} refresh={refresh} />}
    </div>
    <strong className="amount">{Number.isSafeInteger(expense.amount_paise) ? formatPaise(expense.amount_paise) : 'Amount exceeds display range'}</strong>
  </li>)}</ul> : <p>No expenses have been recorded.</p>
}

function EventLedger({ patient, store, data, event, refresh, writable }: {
  patient: Patient; store: CareStore; data: CareData; event: Tables['expense_events']; refresh: () => void; writable: boolean
}) {
  const [balances, setBalances] = useState<{ participant_id: string; balance: number }[]>([])
  const [balanceError, setBalanceError] = useState(false)
  const operation = useOperation()
  const request = useRequestId()
  const people = data.participants.filter(person => person.event_id === event.id).sort((a, b) => a.id.localeCompare(b.id))
  const writer = writable && event.status === 'open'
  const owner = writer && patient.membership.role === 'owner'
  const entries = data.expenses.filter(item => item.event_id === event.id && !item.voided_at)
  const settlements = data.settlements.filter(item => item.event_id === event.id)
  const labelFor = (id: string) => people.find(person => person.id === id)?.name ?? 'Participant'

  useEffect(() => {
    if (!financeWritesEnabled) return
    let active = true
    store.eventBalances(patient.id, event.id).then(rows => {
      if (active) { setBalances(rows); setBalanceError(false) }
    }, () => { if (active) { setBalanceError(true); setBalances([]) } })
    return () => { active = false }
  }, [data, event.id, patient.id, store])

  const creditors = balances.filter(item => item.balance > 0)
  const debtors = balances.filter(item => item.balance < 0)
  const safe = balances.every(item => Number.isSafeInteger(item.balance))
  const anonymous = safe ? people.map((person, index) => {
    const balance = balances.find(row => row.participant_id === person.id)?.balance ?? 0
    return `Participant ${index + 1}: ${balance === 0 ? 'Settled' : `${balance < 0 ? 'Owes' : 'Gets back'} ${formatPaise(Math.abs(balance))}`}`
  }) : []
  return <details className="record">
    <summary><strong>{event.title}</strong><span>{event.starts_on} · {event.status === 'open' ? 'Open' : 'Closed'}</span></summary>
    {writer && <SavedTextEditor store={store} patient={patient} entity="expense_events" id={event.id} author={event.created_by}
      refresh={refresh} fields={[{ key: 'title', label: 'Event title', value: event.title, required: true }]} />}
    <Entries expenses={entries} patient={patient} store={store} writable={writer} refresh={refresh} participants={people} />
    <h3>Participants</h3>
    {people.length ? <ul className="rows">{people.map(person => {
      const balance = balances.find(item => item.participant_id === person.id)?.balance
      return <li key={person.id}><div><span>{person.name}</span>
        {writer && <SavedTextEditor store={store} patient={patient} entity="expense_participants" id={person.id} author={person.created_by}
          refresh={refresh} fields={[{ key: 'name', label: 'Participant name', value: person.name, required: true }]} />}
      </div>{balance !== undefined && safe &&
        <strong>{balance === 0 ? 'Settled' : `${balance < 0 ? 'Owes' : 'Gets back'} ${formatPaise(Math.abs(balance))}`}</strong>}</li>
    })}</ul> : <p>No participants have been added.</p>}
    {balanceError && <p className="error" role="alert">Balances could not be loaded.</p>}
    {writer && <details><summary>Add participant</summary>
      <EditForm label="Add participant" save={async values => { await store.addParticipant(patient.id, event.id, field(values, 'name')); refresh() }}>
        <label>Participant name<input name="name" required /></label>
      </EditForm>
    </details>}
    {writer && people.length > 0 && <details><summary>Add event expense</summary>
      <ExpenseForm patient={patient} store={store} event={event} participants={people} refresh={refresh} />
    </details>}
    <h3>Recorded settlements</h3>
    {settlements.length ? <ul className="rows">{settlements.map(item => <li key={item.id}>
      <div><span>{labelFor(item.from_participant)} → {labelFor(item.to_participant)}</span>
        <p>{item.reverses_id ? 'Reversal · ' : ''}{Number.isSafeInteger(item.amount_paise) ? formatPaise(item.amount_paise) : 'Amount exceeds display range'}</p></div>
      {owner && !item.reverses_id && !settlements.some(other => other.reverses_id === item.id) &&
        <button className="secondary" disabled={operation.busy} onClick={() => {
          if (window.confirm('Record a reversal of this settlement?')) void operation.run(async () => {
            await store.reverseSettlement(patient.id, event.id, item.id)
            refresh()
          })
        }}>Record reversal</button>}
    </li>)}</ul> : <p>No settlements have been recorded.</p>}
    {writer && safe && debtors.length > 0 && creditors.length > 0 && <details><summary>Record a payment</summary>
      <EditForm label="Record confirmed payment" save={async values => {
        const from = field(values, 'from')
        const to = field(values, 'to')
        const amount = parseRupees(field(values, 'amount'))
        const input = { from, to, amount }
        await store.settle(request.idFor(input), patient.id, event.id, from, to, amount)
        request.completed()
        refresh()
      }}>
        <label>Paid by<select name="from">{debtors.map(item => <option value={item.participant_id} key={item.participant_id}>{labelFor(item.participant_id)}</option>)}</select></label>
        <label>Paid to<select name="to">{creditors.map(item => <option value={item.participant_id} key={item.participant_id}>{labelFor(item.participant_id)}</option>)}</select></label>
        <label>Confirmed amount (₹)<input name="amount" inputMode="decimal" required /></label>
        <label className="check"><input type="checkbox" required /> I confirm this payment occurred outside SevaSetu</label>
      </EditForm>
    </details>}
    {owner && !balanceError && balances.length === people.length && balances.every(item => item.balance === 0) &&
      <button className="secondary" disabled={operation.busy} onClick={() => {
        if (window.confirm('Close this event? New entries will be blocked.')) void operation.run(async () => {
          await store.closeEvent(patient.id, event.id)
          refresh()
        })
      }}>Close settled event</button>}
    {operation.error && <p className="error" role="alert">{operation.error}</p>}
    <ShareExpenses expenses={entries} balances={safe && balances.length ? anonymous : undefined} />
  </details>
}

export function Ledger({ patient, store, data, refresh }: { patient: Patient; store: CareStore; data: CareData; refresh: () => void }) {
  const finance = patient.membership.role === 'owner' || patient.membership.finance_access
  if (!finance) return <section className="card"><h2>Patient expenses</h2><p>Your patient role does not include finance access.</p></section>
  const writable = financeWritesEnabled && patient.membership.role !== 'viewer'
  const standalone = data.expenses.filter(expense => !expense.event_id && !expense.voided_at)
  return <>
    <section className="card"><h2>Medical expenses</h2>
      {!financeWritesEnabled && <p>Expense recording is off for this deployment. The administrator needs to apply migration 002 and enable the finance ledger.</p>}
      {financeWritesEnabled && !writable && <p>Your role can view expenses. Ask a caregiver with finance access to record them.</p>}
      {writable && <details><summary>Add expense</summary>
        <ExpenseForm patient={patient} store={store} participants={[]} refresh={refresh} />
      </details>}
      <Entries expenses={standalone} patient={patient} store={store} writable={writable} refresh={refresh} />
      <ShareExpenses expenses={standalone} />
    </section>
    <section className="card"><h2>Hospitalisation and other events</h2>
      {!data.events.length && <p>No expense events have been recorded.</p>}
      {data.events.map(event => <EventLedger key={event.id} patient={patient} store={store} data={data} event={event} refresh={refresh} writable={writable} />)}
      {writable && <details><summary>Create expense event</summary>
        <EditForm label="Create event" save={async values => {
          await store.createEvent(patient.id, field(values, 'title'), field(values, 'start'), optional(values, 'end'))
          refresh()
        }}>
          <label>Event name<input name="title" required /></label>
          <div className="form-row"><label>Start date<input name="start" type="date" defaultValue={kolkataDate()} required /></label>
            <label>End date<input name="end" type="date" /></label></div>
        </EditForm>
      </details>}
    </section>
  </>
}
