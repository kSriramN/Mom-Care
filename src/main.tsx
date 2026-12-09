import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { createSupabaseAuth, createSupabaseRecovery } from './access/supabaseAuth'
import { captureInvitation } from './access/invitationUrl'
import { isPasswordRecoveryPage } from './access/recoveryUrl'
import { ResetPassword } from './access/ResetPassword'
import type { PasswordRecovery } from './access/auth'
import './ui/styles.css'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env
let services: ReturnType<typeof createSupabaseAuth> | undefined
const currentUrl = new URL(window.location.href)
if (currentUrl.searchParams.has('app-update')) {
  currentUrl.searchParams.delete('app-update')
  window.history.replaceState(window.history.state, '', currentUrl)
}
const resetting = isPasswordRecoveryPage(currentUrl)
const invitation = resetting ? null : captureInvitation()
let recovery: PasswordRecovery | undefined
let configurationError = ''
try {
  if (url && key && resetting) recovery = createSupabaseRecovery(url, key, currentUrl)
  else if (url && key) services = createSupabaseAuth(url, key)
  else configurationError = 'Supabase sign-in requires a project URL and publishable key.'
} catch {
  configurationError = 'Check the Supabase project URL and publishable key.'
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>{resetting ? <ResetPassword recovery={recovery} />
    : <App invitation={invitation} auth={services?.auth} care={services?.care} configurationError={configurationError} />}</StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {
    // The online app remains available if a browser blocks service workers.
  })
}
