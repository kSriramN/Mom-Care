# SevaSetu — Product and technical specification v1.0
Status: design baseline, 2026-12-08. Repository: kSriramN/Mom-Care.
## Purpose
Collaborative patient care for families and authorised caregivers; not a diagnostic or prescribing system. Use synthetic data in development.
## MVP requirements and acceptance criteria
| ID | Requirement | Acceptance criteria |
|---|---|---|
| FR-001 | Patient profile | Create/edit patient, contacts, allergies, conditions; switch authorised patient. |
| FR-002 | Health records | Record visits and upload private image/PDF attachments; archive superseded records. |
| FR-003 | Medicine plans | Verified prescription, name, dose, unit, route, fixed times, start/end, conditional or SOS rules; version history. |
| FR-004 | Administration | Today/next/overdue views; individual dose confirmation with actor/time; atomic claim and completion; correction audit. |
| FR-005 | Diet | Verified feed plan, time, quantity, actual feed/flush, tolerance; no automatic reconciliation of conflicting instructions. |
| FR-006 | Expenses | Amount in paise, category, payer, receipt, date, recurring expense flag. |
| FR-007 | Calendar | Prefilled Google Calendar event with date/time, location, generic title, optional recurrence/end; user saves and verifies alert. |
| FR-008 | Updates | Chronological observations and caregiver handover. |
| FR-009 | Vitals | Manual BP, pulse, temperature, glucose, SpO2 with units/time; historical trends; no diagnostic recommendations. |
| FR-010 | Access | Invite individual users; owner, caregiver, viewer; separate financial permission; revoke access. |
| FR-011 | Reports | Daily care summary and expense statement; PDF/CSV export can follow MVP. |
| FR-012 | Inventory | Refill tracking, phase 2. |
| FR-013–015 | Expense events | Create hospitalisation or other event, add expenses, registered or unregistered participants and contributions. |
| FR-016–017 | Split engine | Equal, percentage, exact amounts, expense-specific shares; deterministic paise rounding; balances sum to zero. |
| FR-018 | Settlements | Record full/partial payments and reversals; never imply payment verified by bank. |
| FR-019 | WhatsApp | Preview and share selected text via user action; patient identifiers excluded by default. |
| FR-020–021 | Reports/reimbursements | PDF report and insurance adjustments phase 2; refunds must not double count. |
| FR-022 | Close event | Lock settled event; audited reopen by owner. |
## UX
Mobile-first Material Design-inspired orange with gray and white surfaces, accessible contrast and touch targets, light/dark, responsive. Home: patient selector, next care task, progress, upcoming visits, latest updates. Bottom navigation Home / Records / Care / Expenses / More. Care: Medicines, Diet, Vitals; Expenses: Events, All expenses, Settlements. Use status text plus icons, not colour alone. English initially; translation-ready. Dates Asia/Kolkata by default, currency INR.
## Architecture
Modular monolith, React/TypeScript/Vite PWA, Supabase PostgreSQL/Auth/Realtime/private Storage, Netlify. SOLID, dependency inversion, practical DRY/KISS. Feature modules patients, access, records, medicines, nutrition, vitals, observations, appointments, expenses, splits, settlements, sharing. Each module owns domain, application, presentation and infrastructure adapters as needed. Domain imports no React/Supabase. Application defines ports; infrastructure implements ports; app composition root wires dependencies. Cross-module access via public contracts, not internal tables or components. Pure split strategies and schedule generation; adapters for calendar, sharing, storage. No speculative microservices.
## Data model
UUID PKs, timestamps timestamptz, actor IDs, workspace and patient scoping with composite foreign keys where needed. Tables: workspaces, workspace_members, patients, patient_members, profiles, medical_records, documents, prescription_versions, medication_schedules, dose_occurrences, dose_logs, diet_plans, feed_occurrences, feed_logs, vitals, observations, appointments, expense_events, expenses, expense_participants, expense_contributions, expense_splits, settlements, audit_logs. Immutable clinical history and financial adjustment ledger; archive rather than silently erase. Versioned SQL migrations. Unique dose occurrence per plan version and scheduled instant; reconcile plan edits to avoid overlapping active occurrences.
## Critical workflows
Medication: verified plan -> occurrence -> atomic claim -> administered / not given / uncertain -> audited correction. Claim does not mean given; if uncertain or interrupted, require human reconciliation before another caregiver acts. Record each medicine separately, not group checkbox. Conditional/SOS instructions require human assessment; no autonomous decision. IV administration only by appropriately qualified personnel. Offline show stale/unavailable status; do not permit unverified administration completion or claims. Server transactions, idempotency keys and unique constraints; real-time updates are informational, not a concurrency guarantee.
Diet: preserve original document and conflicting instructions; activate only after confirmation from treating team. Record actual amount and tolerance. No automated clinical dosing/feeding suggestions.
Expenses: contributions minus assigned shares = net balance; subtract net settlements using signed ledger. Validate total shares/contributions, percentages and nonnegative amounts; use integer paise and largest remainder with stable tie-break. Suggest debtor-to-creditor transfers. Example: 65000 rupees split three ways -> 21666.67, 21666.67, 21666.66. Paid 53500, 9500, 2000; B pays A 12166.67, C pays A 19666.66. Partial settlement adjusts remaining balances. Changes after settlement require audited reopening and recomputation.
Calendar: URL adapter opens event draft, never claims saved; reminders depend on calendar settings; recurrence and time-zone verification required. WhatsApp: preview, consent, text share, no private document links or diagnosis by default.
## Security and operations
Deny-by-default RLS on every patient-owned table and storage object; server-enforced membership checks and scoped roles. Never rely on client visibility for security. Invite/revoke with audited server workflows; no service-role keys in browser. Private bucket with short-lived authorised downloads; restrict file types/sizes; avoid PHI in logs, URLs, analytics, caches and push payloads. PWA caches app shell only; clear session on logout. Separate dev/test/prod, synthetic fixtures, backup and restore drills, account recovery, retention/deletion policy. Obtain appropriate patient/representative consent. Review applicable privacy obligations before public launch. No production readiness until security tests pass.
## Test and release gates
Vitest domain tests, integration tests for database RLS/transactions, Playwright end-to-end mobile/desktop. Test cross-workspace denial, revoked members, concurrent dose claims, retry idempotency, plan version overlap, missed/uncertain dose, conflicting diet draft, paise rounding, partial settlement, calendar draft, WhatsApp redaction, attachment access, network loss, responsive overflow, keyboard accessibility, migration/restore. CI lint/typecheck/test/build. No real patient data in fixtures. Each release updates docs and changelog.
## Roadmap and status
1. Design baseline and UI mockups.
2. Scaffold and design system; database migrations and auth.
3. Patient/records/care modules and safe concurrency.
4. Expenses/splits/settlements and calendar/share adapters.
5. End-to-end security and deployment.
Later: inventory, reports, reimbursement, OCR with review, connected devices, multilingual support. Pending: Supabase project configuration, hosting account, actual clinician-verified plans, security review. Proposed stack and policies are not implemented yet.
