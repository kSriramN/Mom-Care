import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { createSupabaseAuth } from './access/supabaseAuth'
import './ui/styles.css'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env
let services: ReturnType<typeof createSupabaseAuth> | undefined
let configurationError = ''
try {
  if (url && key) services = createSupabaseAuth(url, key)
  else configurationError = 'Supabase sign-in requires a project URL and publishable key.'
} catch {
  configurationError = 'Check the Supabase project URL and publishable key.'
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><App auth={services?.auth} care={services?.care} configurationError={configurationError} /></StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {
    // The online app remains available if a browser blocks service workers.
  })
}
