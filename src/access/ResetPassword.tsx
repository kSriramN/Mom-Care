import { useEffect, useState, type FormEvent } from 'react'
import type { PasswordRecovery } from './auth'

export function ResetPassword({ recovery }: { recovery?: PasswordRecovery }) {
  const [mode, setMode] = useState<'checking' | 'invalid' | 'ready' | 'done'>('checking')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    void Promise.resolve().then(() => recovery?.ready()).then(
      valid => { if (current) setMode(valid ? 'ready' : 'invalid') },
      () => { if (current) setMode('invalid') },
    )
    return () => { current = false }
  }, [recovery])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!recovery || saving) return
    const data = new FormData(event.currentTarget)
    const password = String(data.get('password'))
    if (password !== data.get('confirmation')) {
      setError('The passwords do not match.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await recovery.updatePassword(password)
      setMode('done')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not update your password.')
    } finally {
      setSaving(false)
    }
  }

  return <main className="reset-page">
    <section className="card">
      <h1>Reset your SevaSetu password</h1>
      {mode === 'checking' && <p role="status">Checking your reset link…</p>}
      {mode === 'invalid' && <p role="alert">This reset link is invalid or expired. Return to sign-in and select Forgot password to request a new link.</p>}
      {mode === 'done' && <p role="status">Password updated. Sign in with your new password.</p>}
      {mode === 'ready' && <form onSubmit={submit}>
        <label>New password<input name="password" type="password" autoComplete="new-password" minLength={8} required disabled={saving} /></label>
        <label>Confirm new password<input name="confirmation" type="password" autoComplete="new-password" minLength={8} required disabled={saving} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={saving}>{saving ? 'Updating…' : 'Update password'}</button>
      </form>}
      {(mode === 'invalid' || mode === 'done') && <a className="secondary" href="/">Back to sign-in</a>}
    </section>
  </main>
}
