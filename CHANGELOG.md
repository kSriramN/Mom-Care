# Changelog

## 0.3.0

- New indigo, violet and teal theme with a soft gradient background, glass-style cards and a floating mobile navigation bar, in light and dark modes. The orange theme is gone, including the app icon.
- Mobile layout fixes: status labels and rupee amounts no longer split across lines, checkboxes are the right size, the patient selector and dose rows fit narrow phones.
- Expenses can now be corrected: **Change amount or date** (event expenses also re-enter who paid and the split) and **Remove expense** with a reason. Removed expenses stop counting in totals and balances, and every change is kept in an audit table. Requires [migration 009](supabase/migrations/009_expense_amend_and_dose_tick.sql).
- Medicines: a large **Dose given** tick with a one-step confirmation. Caregivers no longer need to claim first, and the day's doses are prepared automatically. Without migration 009 the tick falls back to the previous claim-then-confirm flow.

## 0.2.6

- Changed the light-mode page and app launch background to white.
- Added an in-app update check for the latest published build.
- Made record removal accessible to patient owners and listed archived records separately.

## 0.2.5

- Added an orange and gray theme in light and dark modes and clarified the signed-in user’s patient access label.

- Added email-bound caregiver invitations and in-app registration with a user-chosen password.
- Added itemized expense summaries with optional descriptions for WhatsApp sharing.

## 0.2.4

- Added a Dose given checkbox for claimed doses on Home and in Medicines, and a confirmation action for imported medication drafts.

- Simplified plan status labels and import wording. Existing imported instruction prefixes are shortened in the care views.

## 0.2.3

- Added paired blood pressure entry in systolic/diastolic format and support for formatted rupee and percentage inputs.

## 0.2.2

- Added secure email password recovery and clearer caregiver sign-in errors.

## 0.2.1

- Added Morning, Lunch, and Dinner dashboard views and a WhatsApp link for sharing the app.

- Added edit and clear controls for saved patient text, with role checks, stale-edit protection, and audit history. Verified plans can be copied into corrected unverified drafts.

## 0.2.0

- Added owner-reviewed patient JSON import and export, with atomic imports and unverified plans.
- Displayed the app version under More.

- Added opt-in audited correction and removal of handover, medical record, and appointment notes.

## 0.1.0

- Added the responsive SevaSetu PWA with light and dark themes, caregiver sign-in, patient switching, and daily care dashboard.
- Integrated patient profiles, roles, records, private attachment downloads, medication scheduling and claim/outcome tracking, diet and feeding, vitals, handover, and appointments with the supplied Supabase baseline.
- Added integer-paise equal, percentage and custom splits, anonymous WhatsApp drafts, and Google Calendar drafts.
- Added opt-in incremental migrations for transactional financial records, settlements and reversals, audited archiving, medication plan overlap protection, and uncertain dose reconciliation.
- Added Netlify configuration and automated domain, database, and browser validation.
