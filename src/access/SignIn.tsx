import { useState, type FormEvent } from 'react'
import { LogIn } from 'lucide-react'
import type { Auth } from './auth'

type Mode = 'sign-in' | 'reset' | 'register'
const labels = {
  'sign-in': { title: 'Caregiver sign-in', action: 'Sign in', pending: 'Signing in…' },
  reset: { title: 'Reset your password', action: 'Send reset link', pending: 'Sending…' },
  register: { title: 'Create caregiver account', action: 'Create account', pending: 'Creating account…' },
}

export function SignIn({ auth, configurationError, invited }: { auth?: Auth; configurationError: string; invited?: boolean }) {
  const [pending, setPending] = useState(false)
  const [email, setEmail] = useState('')
  const [mode, setMode] = useState<Mode>('sign-in')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const copy = labels[mode]

  function switchTo(next: Mode) {
    setMode(next)
    setError('')
    setSent(false)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!auth || pending) return
    const form = event.currentTarget
    const data = new FormData(form)
    const password = String(data.get('password') ?? '')
    if (mode === 'register' && password !== data.get('confirm-password')) {
      setError('The passwords do not match.')
      return
    }
    setError('')
    setPending(true)
    try {
      if (mode === 'reset') {
        await auth.requestPasswordReset(email.trim())
        setSent(true)
      } else if (mode === 'register') {
        await auth.register(email.trim(), password)
        form.reset()
        setSent(true)
      } else {
        await auth.signIn(email.trim(), password)
        form.reset()
      }
    } catch (failure) {
      if (mode === 'sign-in') form.reset()
      setError(failure instanceof Error ? failure.message : 'Could not complete the request.')
    } finally {
      setPending(false)
    }
  }

  return <section className="card">
    <div className="section-icon"><LogIn size={22} /></div>
    <h2>{copy.title}</h2>
    {invited && <p className="notice">You have a caregiver invitation. Use the email address the owner invited.</p>}
    {configurationError && <p className="notice" role="status">{configurationError}</p>}
    {sent ? <p className="notice" role="status">{mode === 'reset'
      ? 'If an account exists for that email, a reset link will arrive shortly. Check your spam folder too.'
      : 'Check your inbox for the confirmation email, then return to SevaSetu and sign in. If you were invited, reopen the invitation link after confirming.'}</p> :
      <form key={mode} onSubmit={submit}>
        <label>Email <input type="email" name="email" value={email}
          onChange={event => setEmail(event.target.value)} autoComplete="username" required disabled={!auth || pending} /></label>
        {mode !== 'reset' && <label>Password <input type="password" name="password"
          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
          minLength={mode === 'register' ? 8 : undefined} required disabled={!auth || pending} /></label>}
        {mode === 'register' && <label>Confirm password <input type="password" name="confirm-password"
          autoComplete="new-password" minLength={8} required disabled={!auth || pending} /></label>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={!auth || pending}>{pending ? copy.pending : copy.action}</button>
      </form>}
    <div className="tabs">
      {mode === 'sign-in' ? <>
        <button className="secondary" disabled={!auth || pending} onClick={() => switchTo('reset')}>Forgot password?</button>
        <button className="secondary" disabled={!auth || pending} onClick={() => switchTo('register')}>Create caregiver account</button>
      </> : <button className="secondary" disabled={pending} onClick={() => switchTo('sign-in')}>Back to sign-in</button>}
    </div>
  </section>
}
