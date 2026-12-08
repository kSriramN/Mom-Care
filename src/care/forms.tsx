import { useRef, useState, type FormEvent, type ReactNode } from 'react'

export const kolkataDate = (value = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(value)
export const kolkataTime = (value: string) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).format(new Date(value))
export const localInstant = (value: string) => new Date(value + '+05:30').toISOString()
export const field = (data: FormData, name: string) => String(data.get(name) ?? '').trim()
export const optional = (data: FormData, name: string) => field(data, name) || null
export const quantity = (data: FormData, name: string) => optional(data, name) === null ? null : Number(field(data, name))

export function useOperation(message = 'That action could not be completed. Check your access and refresh before trying again.') {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const running = useRef(false)

  async function run(action: () => Promise<void>) {
    if (running.current) return false
    running.current = true
    setBusy(true)
    setError('')
    try {
      await action()
      return true
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : message)
      return false
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return { run, busy, error }
}

export function EditForm({ children, save, label }: { children: ReactNode; save: (data: FormData) => Promise<void>; label: string }) {
  const { run, busy, error } = useOperation()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    if (await run(() => save(data))) form.reset()
  }
  return <form onSubmit={submit}>
    <fieldset disabled={busy}>{children}<button className="primary">{busy ? 'Saving…' : label}</button></fieldset>
    {error && <p role="alert" className="error">{error}</p>}
  </form>
}
