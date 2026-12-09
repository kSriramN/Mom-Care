import { useState } from 'react'
import type { Tables } from '../care/care'
import { useOperation } from '../care/forms'
import { whatsappDraft } from '../sharing/links'
import { expenseReport } from './expenseReport'

export function ShareExpenses({ expenses, balances }: { expenses: Tables['expenses'][]; balances?: string[] }) {
  const [includeDescriptions, setIncludeDescriptions] = useState(false)
  const [copied, setCopied] = useState(false)
  const copy = useOperation()
  if (!expenses.length && !balances?.length) return null
  if (expenses.some(expense => !Number.isSafeInteger(expense.amount_paise))) {
    return <p>The expense summary is unavailable because an amount exceeds the supported range.</p>
  }
  const report = expenseReport(expenses, includeDescriptions, balances)
  return <details>
    <summary>Share itemized expense summary</summary>
    <label className="check"><input type="checkbox" checked={includeDescriptions} onChange={event => {
      setIncludeDescriptions(event.target.checked)
      setCopied(false)
    }} /> Include expense descriptions</label>
    <p>Review the text before sharing. Leave descriptions off if they contain private details.</p>
    <pre>{report}</pre>
    <div className="tabs">
      <a className="primary" href={whatsappDraft(report)} target="_blank" rel="noreferrer">Open WhatsApp draft</a>
      <button type="button" className="secondary" disabled={copy.busy} onClick={() => void copy.run(async () => {
        await navigator.clipboard.writeText(report)
        setCopied(true)
      })}>Copy summary</button>
    </div>
    {copied && <p role="status">Summary copied.</p>}
    {copy.error && <p className="error" role="alert">Select the summary text to copy it manually.</p>}
  </details>
}
