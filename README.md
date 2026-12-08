# SevaSetu

SevaSetu is a React, TypeScript, and Vite PWA for coordinating family care. Supabase Auth, Postgres, and private Storage provide caregiver sign-in, patient-scoped records, and the transactional medication workflow.

## Run locally

Use Node.js 24 and npm. From the repository checkout:

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local`. Use the public browser key. Keep service-role keys and database credentials out of Vite variables, the repository, and browser code. With no Supabase configuration, the bill split and Calendar draft tools remain available.

Create password-enabled caregiver accounts in Supabase Auth. In the app, a signed-in user can create a patient and becomes that patient's owner. To grant access, enter the existing caregiver's Auth user ID in **More → Caregiver access**. The owner can grant caregiver or viewer access and assign finance access separately. Use only fictional patients and accounts in development and staging.

## Database and deployment

- [001_foundation.sql](supabase/migrations/001_foundation.sql) is the supplied baseline. The existing project already has this migration. Keep it as a schema reference and use it to bootstrap a new dedicated development database.
- [002_finance_ledger.sql](supabase/migrations/002_finance_ledger.sql) adds transactional expense and settlement RPCs. After staging validation and application, set `VITE_ENABLE_FINANCE_LEDGER=true` and rebuild.
- [003_care_safeguards.sql](supabase/migrations/003_care_safeguards.sql) adds audited archiving, overlap protection for newly verified medication plans, and owner reconciliation of uncertain outcomes. After staging validation and application, set `VITE_ENABLE_CARE_SAFEGUARDS=true` and rebuild.
- [004_care_note_corrections.sql](supabase/migrations/004_care_note_corrections.sql) adds audited editing and removal of handover, health record, and appointment notes. It depends on the baseline. After staging validation and application, set `VITE_ENABLE_NOTE_CORRECTIONS=true` and rebuild.
- [005_patient_transfer.sql](supabase/migrations/005_patient_transfer.sql) adds the owner-only import transaction. Once applied, set `VITE_ENABLE_PATIENT_TRANSFER=true` and rebuild to enable **More → Import and export patient data**.
- All optional features default to off. The database still enforces all authorization when the UI features are enabled. Review the [project status](PROJECT_STATUS.md) before applying migrations to the existing project.
- In Netlify, connect the repository and set the same `VITE_*` build variables under environment settings. Netlify reads the build command and publish directory from `netlify.toml`. Deployment is separate from applying SQL.

## Development checks

```sh
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to use an installed Chromium. Vitest covers domain calculations and runs the actual migrations in isolated PGlite with minimal Supabase role, identity, and Storage fixtures. Playwright intercepts the Supabase HTTP calls with fictional responses. The browser and SQL checks exercise different boundaries and neither connects to the live project.

## Care and privacy

- An owner verifies fixed schedules against the treating clinician’s instructions and prepares doses for a selected date. A caregiver first claims a dose, then separately records the outcome. An uncertain dose requires human reconciliation.
- Private records and attachments are patient-scoped. Uploads use opaque paths and downloads require the signed-in session. The baseline Storage policies provide no delete operation. If a file upload succeeds and metadata linking fails, a project administrator must reconcile the orphan.
- The production service worker provides an offline message for navigations. It does not cache application data. Existing tabs hide patient screens when the browser reports offline.
- Google Calendar opens a generic draft using India Standard Time. Review it, save it and verify that alerts are configured. WhatsApp preview excludes patient identifiers and participant names by default.

## Import and export patient data

Sign in as the patient owner and choose the patient under **More**. The JSON export includes the profile, health record text, medication and feeding plans, vitals, handover notes, and appointments. Store this file securely. It excludes attachments, care administration logs, archived entries, billing, access roles, and audit history.

Choose a SevaSetu JSON file and review its sections and destination patient before importing. Import fills blank profile fields, preserves the existing patient name and populated fields, and adds entries in one transaction. Identical retries are skipped. Medication and feeding plans remain unverified. You can attach original documents through **Records**. Keep reminders and appointment entries tied to confirmed times.
