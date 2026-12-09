import { useState, type FormEvent } from 'react'
import { LogIn } from 'lucide-react'
import type { Auth } from './auth'

export function SignIn({ auth, configurationError }: { auth?: Auth; configurationError: string }) {
  const [pending, setPending] = useState(false)
  const [email, setEmail] = useState('')
  const [reset, setReset] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!auth || pending) return
    const form = event.currentTarget
    const data = new FormData(form)
    setError('')
    setPending(true)
    try {
      if (reset) {
        await auth.requestPasswordReset(email.trim())
        setSent(true)
      } else {
        await auth.signIn(email.trim(), String(data.get('password')))
        form.reset()
      }
    } catch (failure) {
      if (!reset) form.reset()
      setError(failure instanceof Error ? failure.message : 'Could not complete the request.')
    } finally {
      setPending(false)
    }
  }

  return <section className="card">
    <div className="section-icon"><LogIn size={22} /></div>
    <h2>{reset ? 'Reset your password' : 'Caregiver sign-in'}</h2>
    <p>{reset ? 'Enter the email for your caregiver account.' : 'Use the email and password for your caregiver account.'}</p>
    {configurationError && <p className="notice" role="status">{configurationError}</p>}
    {sent ? <p className="notice" role="status">If an account exists for that email, a reset link will arrive shortly. Check your spam folder too.</p> :
      <form onSubmit={submit}>
        <label>Email <input type="email" name="email" value={email}
          onChange={event => setEmail(event.target.value)} autoComplete="username" required disabled={!auth || pending} /></label>
        {!reset && <label>Password <input type="password" name="password" autoComplete="current-password" required disabled={!auth || pending} /></label>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={!auth || pending}>
          {reset ? pending ? 'Sending…' : 'Send reset link' : pending ? 'Signing in…' : 'Sign in'}
        </button>
      </form>}
    <button className="secondary" disabled={!auth || pending} onClick={() => {
      setReset(!reset)
      setError('')
      setSent(false)
    }}>{reset ? 'Back to sign-in' : 'Forgot password?'}</button>
  </section>
}
