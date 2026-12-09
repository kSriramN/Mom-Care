import { useState, type FormEvent } from 'react'
import { expenseSummary, whatsappDraft } from '../sharing/links'
import { formatPaise, parsePercentage, parseRupees, splitExpense, type SplitMethod } from './split'

export function SplitCalculator() {
  const [method, setMethod] = useState<SplitMethod>('equal')
  const [count, setCount] = useState(3)
  const [result, setResult] = useState<{ total: number; shares: number[] }>()
  const [error, setError] = useState('')

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setResult(undefined)
    setError('')
    const data = new FormData(event.currentTarget)
    try {
      const total = parseRupees(String(data.get('total')))
      const values = Array.from({ length: count }, (_, index) =>
        method === 'equal' ? 0 : (method === 'percentage' ? parsePercentage : parseRupees)(String(data.get(`share-${index}`))))
      setResult({ total, shares: splitExpense(total, method, values) })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The split could not be calculated.')
    }
  }

  const summary = result ? expenseSummary(result.total, result.shares) : ''

  return <section className="card">
    <h2>Bill split calculator</h2>
    <p>Calculate shares in rupees. This calculator keeps amounts in the current page.</p>
    <form onSubmit={calculate} onChange={() => { setResult(undefined); setError('') }}>
      <label>Expense total (₹) <input name="total" inputMode="decimal" required placeholder="0.00" /></label>
      <div className="form-row">
        <label>Split method <select value={method} onChange={event => setMethod(event.target.value as SplitMethod)}>
          <option value="equal">Equal shares</option>
          <option value="percentage">By percentage</option>
          <option value="custom">Custom amounts</option>
        </select></label>
        <label>Participants <select value={count} onChange={event => setCount(Number(event.target.value))}>
          {Array.from({ length: 20 }, (_, index) => <option key={index + 1}>{index + 1}</option>)}
        </select></label>
      </div>
      {method !== 'equal' && <div className="form-row" key={method}>
        {Array.from({ length: count }, (_, index) => <label key={index}>
          Participant {index + 1} ({method === 'percentage' ? '%' : '₹'})
          <input name={`share-${index}`} inputMode="decimal" required />
        </label>)}
      </div>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary">Calculate shares</button>
    </form>
    {result && <div className="result">
      <h3>Shares</h3>
      <dl>{result.shares.map((share, index) => <div key={index}><dt>Participant {index + 1}</dt><dd>{formatPaise(share)}</dd></div>)}</dl>
      <details><summary>Preview WhatsApp message</summary>
        <pre>{summary}</pre>
        <a className="primary" href={whatsappDraft(summary)} target="_blank" rel="noreferrer">Open WhatsApp draft</a>
      </details>
    </div>}
  </section>
}
