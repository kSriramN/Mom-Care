import { createClient } from '@supabase/supabase-js'
import { createCareStore } from '../care/supabaseCare'
import type { CareStore } from '../care/care'
import type { Auth } from './auth'

export function createSupabaseAuth(url: string, key: string): { auth: Auth; care: CareStore } {
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname))) {
    throw new Error('Configure a valid Supabase HTTPS URL.')
  }
  if (!key.startsWith('sb_publishable_')) {
    throw new Error('Configure a Supabase publishable key.')
  }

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
      if (error) throw error
    },
    async signOut() {
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) throw error
    },
  }
  return { auth, care: createCareStore(client) }
}
