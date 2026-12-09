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
- [006_saved_text_corrections.sql](supabase/migrations/006_saved_text_corrections.sql) adds audited text edits and clearing for supported records. Apply it before deploying v0.2.1. It requires the baseline and has no new build flag.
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

## Amend saved text

Open an entry and choose **Edit saved text**. Use **Clear** on an optional field and then **Save text changes** to remove its current text. Required fields need a replacement value. Owners can amend patient entries, and caregivers can amend their own where permitted. Financial changes require finance access and an open event when the entry belongs to one. Observation, appointment, and medical record **Edit note** / **Remove note** actions use migration 004 and its build flag.

Verified medication and feeding plans can be corrected through a separate unverified draft. The active plan remains in place while the treating team reviews the proposed correction. Dose outcomes and ledger amounts are unaffected by text edits. Prior text from the correction RPC remains in the owner-only audit history.

## Day dashboard and sharing

Home opens to the current India Standard Time period by default. Morning covers midnight to 11:59, Lunch covers 12:00–16:59, and Dinner covers 17:00 onward. Select a period to see its medicine, feeding, appointment, and handover sections. Draft medicines and feeds are marked unverified. Conditional medicines and those without fixed times are available in their detailed care views.

**More → Share app link on WhatsApp** opens a draft containing only the app home URL. Recipients still sign in and need their own patient access.

## Password recovery

In **Supabase → Authentication → URL Configuration**, set the Site URL to the published app origin and add the reset callback to Redirect URLs. For the production site, add `https://sevasethu.netlify.app/reset-password`. Use the standard Supabase recovery email template with `{{ .ConfirmationURL }}`. Configure custom SMTP if recovery email must reach addresses outside the Supabase project team. The default mail service only delivers to project team addresses.

On the SevaSetu sign-in page, select **Forgot password?** and enter the caregiver's Auth email. After following the link, choose a new password and sign in. The reset page uses a separate in-memory session and does not open patient records. Password recovery does not change patient membership.

## Record blood pressure

In **Care → Vitals and handover → Log a vital**, choose **Blood pressure (mmHg)** and enter both numbers as displayed on the monitor, for example `110/50`. Both values are saved together with one timestamp. Previous single-value entries remain available. The existing database supports this without a migration.

## Invite caregivers from the app

Apply [migration 008](supabase/migrations/008_caregiver_invitations.sql). In Supabase Auth, enable email sign-ups and email confirmation, set the Site URL to the app URL, and enable email delivery for caregivers using custom SMTP if needed. No new Netlify variable is required.

The patient owner opens **More → Caregiver access → Invite by email**, selects the role and optional expense access, and privately sends the one-time link. The user opens the link and selects **Create caregiver account** to set their own password. Existing users can sign in directly. After email confirmation, reopen the invitation link if needed, sign in with the invited address, and click **Accept invitation**. Registration alone grants no access to another person's records.

## Record and share expenses

Apply migration 002 if needed, set `VITE_ENABLE_FINANCE_LEDGER=true` in Netlify production build variables, and deploy. An owner or caregiver with finance access can use **Expenses → Medical expenses → Add expense** to record what the expense was for, its category, amount, date, and payer. Use an expense event to record a shared charge and split it among the event's participants.

Open **Share itemized expense summary** to preview categories, dates, amounts, the total, and event balances when available. Select **Include expense descriptions** if you want the descriptions in your WhatsApp draft. Payer names and notes stay out of the summary.

## Tick off a medication dose

If the plan is a draft, the owner who created or imported it can open it under **Care → Medicines → Medication plans**, check the prescription and dates, and select **Confirm medication plan**. This action requires [migration 007](supabase/migrations/007_confirm_medication_draft.sql). It does not create any doses.

On Home, an owner can prepare an individual scheduled dose. Claim the prepared dose before administering it. Once it has been given, tick **Dose given** on Home or under **Care → Medicines**. The checkbox stays checked once the dose is recorded. Other outcomes are available under **Care → Medicines**. No new Netlify variable is needed.

## Update the installed web app

Open **More → App version → Check for updates**. SevaSetu checks the latest published production build on the same host. If it finds a different build, save any open changes and select **Reload to update**. A GitHub merge becomes available after the hosting platform builds and publishes it.

## Remove a record from the active list

As the patient owner, open **Records**, expand the record, and choose **Remove record → Move to archive** after entering a reason. The record disappears from the active list and is listed under **Archived records**. Its text and attachments remain in storage. This action uses migration 003 and does not require the care safeguards build flag.

## Correct a saved expense amount

Apply [migration 009](supabase/migrations/009_expense_amount_corrections.sql) after migration 002. Open **Expenses**, expand **Edit amount** under the expense, and save the corrected amount. For an open event, existing shares and contributions are rescaled in the same proportions and rounded to paise. Active settlements must be reversed before an event amount can change. Previous amounts and allocations are retained in the audit history.
