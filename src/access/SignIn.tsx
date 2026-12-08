import { useState, type FormEvent } from 'react'
import { LogIn } from 'lucide-react'
import type { Auth } from './auth'

export function SignIn({ auth, configurationError }: { auth?: Auth; configurationError: string }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!auth || pending) return
    const form = event.currentTarget
    const data = new FormData(form)
    setError('')
    setPending(true)
    try {
      await auth.signIn(String(data.get('email')).trim(), String(data.get('password')))
      form.reset()
    } catch {
      form.reset()
      setError('Sign-in failed. Check your credentials and connection, then try again.')
    } finally {
      setPending(false)
    }
  }

  return <section className="card">
    <div className="section-icon"><LogIn size={22} /></div>
    <h2>Caregiver sign-in</h2>
    <p>Use the email and password for your caregiver account.</p>
    {configurationError && <p className="notice" role="status">{configurationError}</p>}
    <form onSubmit={submit}>
      <label>Email <input type="email" name="email" autoComplete="username" required disabled={!auth || pending} /></label>
      <label>Password <input type="password" name="password" autoComplete="current-password" required disabled={!auth || pending} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={!auth || pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </section>
}
