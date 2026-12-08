import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:4173',
    env: {
      VITE_SUPABASE_URL: 'http://127.0.0.1:55531',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_browser_fixture',
      VITE_ENABLE_FINANCE_LEDGER: 'false',
      VITE_ENABLE_NOTE_CORRECTIONS: 'true',
      VITE_ENABLE_PATIENT_TRANSFER: 'true',
    },
  },
})
