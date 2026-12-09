import { createClient } from '@supabase/supabase-js'
import { createCareStore } from '../care/supabaseCare'
import type { CareStore } from '../care/care'
import type { Auth, PasswordRecovery } from './auth'
import { hasRecoveryToken, passwordRecoveryUrl } from './recoveryUrl'

function validateConfig(url: string, key: string) {
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname))) {
    throw new Error('Configure a valid Supabase HTTPS URL.')
  }
  if (!key.startsWith('sb_publishable_')) {
    throw new Error('Configure a Supabase publishable key.')
  }

}

export function createSupabaseAuth(url: string, key: string): { auth: Auth; care: CareStore } {
  validateConfig(url, key)
  const client = createClient(url, key, { auth: { detectSessionInUrl: false } })
  const auth: Auth = {
    observe(onAccount) {
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        const user = session?.user
        onAccount(user?.email ? { id: user.id, email: user.email } : null)
      })
      return () => data.subscription.unsubscribe()
    },
    async signIn(email, password) {
      const { error } = await client.auth.signInWithPassword({ email, password })
      if (error?.code === 'invalid_credentials') throw new Error('Sign-in failed. Check your email and password, or use Forgot password.')
      if (error?.code === 'email_not_confirmed') throw new Error('Confirm your email before signing in.')
      if (error?.status === 429) throw new Error('Too many attempts. Wait a few minutes and try again.')
      if (error) throw new Error('Sign-in is unavailable. Check your connection and try again.')
    },
    async register(email, password) {
      const { error } = await client.auth.signUp({
        email, password, options: { emailRedirectTo: new URL('/', window.location.origin).href },
      })
      if (error?.code === 'signup_disabled') throw new Error('Registration is disabled. Ask the app administrator to enable it.')
      if (error?.status === 429) throw new Error('Too many requests. Wait a few minutes and try again.')
      if (error?.code === 'weak_password') throw new Error('Choose a stronger password.')
      if (error) throw new Error('Could not register. Check your email and try again.')
    },
    async requestPasswordReset(email) {
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: passwordRecoveryUrl(window.location.origin),
      })
      if (error?.status === 429) throw new Error('Too many requests. Wait a few minutes and try again.')
      if (error) throw new Error('Could not request a reset link. Try again later.')
    },
    async signOut() {
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) throw error
    },
  }
  return { auth, care: createCareStore(client) }
}

export function createSupabaseRecovery(url: string, key: string, callback: URL): PasswordRecovery {
  validateConfig(url, key)
  const recoveryLink = hasRecoveryToken(callback)
  const client = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      storageKey: 'sevasetu-password-recovery',
      detectSessionInUrl: recoveryLink ? (_url, params) => params.type === 'recovery' : false,
      flowType: 'implicit',
    },
  })
  async function ready() {
    if (!recoveryLink) return false
    const { data, error } = await client.auth.getSession()
    return !error && data.session !== null
  }
  return {
    ready,
    async updatePassword(password) {
      if (!await ready()) throw new Error('This reset link is invalid or expired. Request a new one.')
      const { error } = await client.auth.updateUser({ password })
      if (error?.code === 'weak_password') throw new Error('Choose a stronger password and try again.')
      if (error?.code === 'same_password') throw new Error('Choose a password different from your previous password.')
      if (error) throw new Error('Could not update your password. Try again or request a fresh reset link.')
      await client.auth.signOut({ scope: 'local' })
    },
  }
}
