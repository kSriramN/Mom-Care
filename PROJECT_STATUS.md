# Project status

## Available with the Supabase baseline

- Patient create, edit, and switch. Email/password sign-in with one account per caregiver. Patient membership and finance access are managed by the patient owner using an existing Auth user ID.
- Health record creation, search, and private PDF/image upload and download.
- Medication plans, per-date fixed dose preparation, atomic claim, and separate administration outcome. Conditional and SOS instructions are displayed for human assessment.
- Confirmed feeding plans, feeding/flush and tolerance logs, manual vitals, chronological observations, and appointment tracking.
- Daily progress for prepared medicine doses and verified feeds, upcoming tasks and appointments, and latest handover notes.
- Read-only financial data for users with finance access. Standalone calculator for equal, percentage and exact splits. WhatsApp and Calendar drafts require explicit user action.

## Available after incremental migrations and build flags

- Medical expenses, a recurring flag, hospitalisation and other expense events, manual participant creation, single-payer expense entries with transactional allocations, partial/full settlement entries, reversal, and closing a settled event.
- Owner archiving of records and plans with a reason, server-side overlap checks for newly verified plans with the same normalized name, and an audited resolution for an uncertain dose.
- Note corrections for handover, medical records, and appointments. Owners can correct any such note for their patient, and caregivers can correct their own. Removal hides the handover or clears the record or appointment note while retaining the previous text in the owner-only audit table.
- No live migration or deployment was performed during development. Verify the incremental migrations against a dedicated staging Supabase instance with fictional accounts before applying them to the existing project.

- JSON transfer for patient owners, with a review step, transactional import, and duplicate protection. Attachments and care logs remain in the app. Version appears under More.

- Saved text corrections for records, attachment names, appointments, draft plans, care logs, vital labels, and ledger descriptions. Verified plans use a corrected draft while the active plan stays in place. Migration 006 is required.

## Pending

- Email invitation and password recovery UX, display names for caregivers, and live access-revocation propagation across already open tabs. Database permissions apply to each request. The UI also rechecks when refocused.
- Automated occurrence generation and reminders, recurrence for Calendar drafts, explicit plan supersession/linked prescription versions, staff handoff for abandoned claims, and review of overlapping legacy schedules.
- Multi-payer recording, receipt attachments, automatic recurrence of expenses, audited reopening, and export. The recurring flag currently classifies an expense without scheduling future rows.
- Deployment and live Supabase Auth, Storage, and Realtime verification. The app currently refreshes after updates and on window focus.
