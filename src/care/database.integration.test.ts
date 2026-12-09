import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, expect, it } from 'vitest'

const owner = '00000000-0000-4000-8000-000000000001'
const caregiver = '00000000-0000-4000-8000-000000000002'
const outsider = '00000000-0000-4000-8000-000000000003'
const viewer = '00000000-0000-4000-8000-000000000004'
const db = new PGlite()
let patient: string

async function actAs(user: string) {
  await db.exec('set role authenticated')
  await db.query("select set_config('test.user_id',$1,false)", [user])
}

beforeAll(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create schema storage;
    grant usage on schema auth,storage to authenticated,anon;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    insert into auth.users(id) values ('${owner}'), ('${caregiver}'), ('${outsider}'), ('${viewer}');
    update auth.users set email='fixture-' || right(id::text,1) || '@example.test', email_confirmed_at=now();
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('test.user_id',true),'')::uuid $$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant select,insert on storage.objects to authenticated;
    create publication supabase_realtime;
  `)
  // Exercise the production rollout in which draft confirmation shipped before optional archival.
  for (const migration of ['001_foundation', '002_finance_ledger', '007_confirm_medication_draft', '003_care_safeguards', '004_care_note_corrections', '005_patient_transfer', '006_saved_text_corrections', '008_caregiver_invitations', '009_expense_amend_and_dose_tick']) {
    await db.exec(await readFile(new URL(`../../supabase/migrations/${migration}.sql`, import.meta.url), 'utf8'))
  }
  await actAs(owner)
  const result = await db.query<{ patient: string }>("select public.create_patient('Fictional patient') as patient")
  patient = result.rows[0].patient
  await db.query("select public.set_caregiver($1,$2,'caregiver',false), public.set_caregiver($1,$3,'viewer',true)", [patient, caregiver, viewer])
}, 30000)

afterAll(() => db.close())

it('enforces the patient, viewer, finance, and storage boundaries and revokes access', async () => {
  await actAs(outsider)
  expect((await db.query('select id from public.patients')).rows).toEqual([])
  await expect(db.query("insert into public.observations(patient_id,notes) values($1,'Synthetic note')", [patient])).rejects.toThrow(/row-level security/)
  await expect(db.query("insert into storage.objects(bucket_id,name) values('sevasetu-medical',$1)", [patient + '/fixture'])).rejects.toThrow(/row-level security/)

  await actAs(caregiver)
  expect((await db.query('select id from public.patients')).rows).toEqual([{ id: patient }])
  await db.query("insert into public.observations(patient_id,notes) values($1,'Synthetic note')", [patient])
  await db.query("insert into storage.objects(bucket_id,name) values('sevasetu-medical',$1)", [patient + '/fixture'])
  await expect(db.query("select public.create_expense_event($1,'Synthetic event',current_date,null)", [patient])).rejects.toThrow(/Access denied/)

  await actAs(viewer)
  expect((await db.query('select notes from public.observations')).rows).toEqual([{ notes: 'Synthetic note' }])
  expect((await db.query('select name from storage.objects')).rows).toEqual([{ name: patient + '/fixture' }])
  await expect(db.query("select public.create_expense_event($1,'Synthetic event',current_date,null)", [patient])).rejects.toThrow(/Access denied/)
  await expect(db.query("insert into public.observations(patient_id,notes) values($1,'Denied')", [patient])).rejects.toThrow(/row-level security/)

  await actAs(owner)
  await db.query('select public.revoke_caregiver($1,$2)', [patient, viewer])
  await actAs(viewer)
  expect((await db.query('select id from public.patients')).rows).toEqual([])
  expect((await db.query('select name from storage.objects')).rows).toEqual([])
})

it('creates each dose once and accepts one claim and a single claimant outcome', async () => {
  await actAs(owner)
  const scheduledAt = '2027-01-01T08:00:00+05:30'
  const plan = await db.query<{ id: string }>(`
    insert into public.medication_schedules(patient_id,name,dose,route,schedule_type,times_local,starts_on,verified_at,verified_by)
    values($1,'Fictional medicine','Fixture quantity','Fixture route','fixed',array['08:00'::time],'2027-01-01',now(),auth.uid())
    returning id
  `, [patient])
  const schedule = plan.rows[0].id
  const args = [schedule, scheduledAt]
  const created = await db.query<{ id: string }>('select public.create_dose($1,$2) as id', args)
  expect((await db.query('select public.create_dose($1,$2) as id', args)).rows).toEqual(created.rows)
  const dose = created.rows[0].id

  await actAs(caregiver)
  const competing = await Promise.allSettled([
    db.query('select public.claim_dose($1)', [dose]),
    db.query('select public.claim_dose($1)', [dose]),
  ])
  expect(competing.map(result => result.status).sort()).toEqual(['fulfilled', 'rejected'])
  expect((await db.query('select status from public.dose_occurrences where id=$1', [dose])).rows).toEqual([{ status: 'claimed' }])
  await actAs(owner)
  await expect(db.query("select public.finish_dose($1,'given')", [dose])).rejects.toThrow(/Claim missing/)
  await actAs(caregiver)
  await db.query("select public.finish_dose($1,'given')", [dose])
  await expect(db.query("select public.finish_dose($1,'given')", [dose])).rejects.toThrow(/Claim missing/)
  expect((await db.query('select status from public.dose_logs where occurrence_id=$1 order by created_at', [dose])).rows)
    .toEqual([{ status: 'claimed' }, { status: 'given' }])
})

it('records balanced expenses atomically and validates partial settlements and reversals', async () => {
  await actAs(owner)
  const event = (await db.query<{ id: string }>("select public.create_expense_event($1,'Synthetic hospitalisation',current_date,null) as id", [patient])).rows[0].id
  await db.query("select public.add_expense_participant($1,$2,'Participant A'), public.add_expense_participant($1,$2,'Participant B')", [patient, event])
  const participants = await db.query<{ id: string }>('select id from public.expense_participants where event_id=$1 order by name', [event])
  const [payer, debtor] = participants.rows.map(person => person.id)
  const expense = '00000000-0000-4000-8000-000000000100'
  const insert = "select public.record_expense($1,$2,$3,'Fixture bill','Fixture',101,current_date,false,null,$4,$5,$6)"
  await expect(db.query(insert, [expense, patient, event, outsider, [payer, debtor], [51, 50]])).rejects.toThrow(/foreign key/)
  expect((await db.query('select id from public.expenses where id=$1', [expense])).rows).toEqual([])
  await expect(db.query(insert, [expense, patient, event, payer, [payer, debtor], [51, 49]])).rejects.toThrow(/allocation/)
  const allocation = [expense, patient, event, payer, [payer, debtor], [51, 50]]
  await db.query(insert, allocation)
  await db.query(insert, allocation)
  expect((await db.query('select amount_paise from public.expense_splits where expense_id=$1 order by amount_paise', [expense])).rows)
    .toEqual([{ amount_paise: 50 }, { amount_paise: 51 }])

  const settlement = '00000000-0000-4000-8000-000000000101'
  const pay = 'select public.record_settlement($1,$2,$3,$4,$5,$6)'
  const args = [settlement, patient, event, debtor, payer]
  await expect(db.query(pay, [...args, 51])).rejects.toThrow(/exceeds/)
  await db.query(pay, [...args, 20])
  await db.query(pay, [...args, 20])
  const balances = () => db.query('select balance from public.expense_balances($1,$2) order by balance', [patient, event])
  expect((await balances()).rows).toEqual([{ balance: '-30' }, { balance: '30' }])
  await expect(db.query('select public.close_expense_event($1,$2)', [patient, event])).rejects.toThrow(/Outstanding/)
  await db.query('select public.reverse_settlement($1,$2,$3)', [patient, event, settlement])
  await db.query('select public.reverse_settlement($1,$2,$3)', [patient, event, settlement])
  expect((await balances()).rows).toEqual([{ balance: '-50' }, { balance: '50' }])
  await db.query(pay, ['00000000-0000-4000-8000-000000000102', patient, event, debtor, payer, 50])
  await db.query('select public.close_expense_event($1,$2)', [patient, event])
  await expect(db.query("select public.add_expense_participant($1,$2,'Participant C')", [patient, event])).rejects.toThrow(/closed/)
})

it('rejects overlapping verified plans and audits a confirmed uncertain-dose resolution and archive', async () => {
  await actAs(owner)
  const insert = `
    insert into public.medication_schedules(patient_id,name,dose,route,schedule_type,times_local,starts_on,verified_at,verified_by)
    values($1,$2,'Fixture quantity','Fixture route','fixed',array['08:00'::time],'2027-02-01',now(),auth.uid())
    returning id
  `
  const plan = (await db.query<{ id: string }>(insert, [patient, 'Fictional medicine Z'])).rows[0].id
  await expect(db.query(insert, [patient, ' fictional MEDICINE z '])).rejects.toThrow(/Overlapping/)
  const dose = (await db.query<{ id: string }>("select public.create_dose($1,'2027-02-01T08:00:00+05:30') as id", [plan])).rows[0].id
  const archive = "select public.archive_care_item($1,'medication_schedule',$2,'Fixture archive')"
  await actAs(caregiver)
  await db.query('select public.claim_dose($1)', [dose])
  await expect(db.query(archive, [patient, plan])).rejects.toThrow(/Access denied/)
  await db.query("select public.finish_dose($1,'uncertain')", [dose])
  await expect(db.query("select public.reconcile_dose($1,'not_given','Fixture confirmation')", [dose])).rejects.toThrow(/access denied/)
  await actAs(owner)
  await expect(db.query(archive, [patient, plan])).rejects.toThrow(/Reconcile/)
  await db.query("select public.reconcile_dose($1,'not_given','Fixture confirmation')", [dose])
  await db.query(archive, [patient, plan])
  expect((await db.query('select entity_id,reason from public.care_archive_log where patient_id=$1', [patient])).rows)
    .toEqual([{ entity_id: plan, reason: 'Fixture archive' }])
  expect((await db.query('select status from public.dose_occurrences where id=$1', [dose])).rows).toEqual([{ status: 'not_given' }])
})

it('limits note amendments and removals and preserves previous text in owner-only history', async () => {
  await actAs(caregiver)
  const inserted = await db.query<{ id: string }>(
    "insert into public.observations(patient_id,notes) values($1,'Fictional note') returning id", [patient])
  const id = inserted.rows[0].id
  const amend = "select public.correct_care_note($1,'observations',$2,$3,$4)"
  await actAs(owner)
  await db.query("select public.set_caregiver($1,$2,'viewer',false), public.set_caregiver($1,$3,'caregiver',false)", [patient, viewer, outsider])
  await actAs(viewer)
  await expect(db.query(amend, [patient, id, 'Fictional note', 'Denied'])).rejects.toThrow(/access denied/)
  await actAs(outsider)
  await expect(db.query(amend, [patient, id, 'Fictional note', 'Denied'])).rejects.toThrow(/access denied/)
  await actAs(caregiver)
  await db.query(amend, [patient, id, 'Fictional note', 'Amended fictional note'])
  await expect(db.query(amend, [patient, id, 'Fictional note', null])).rejects.toThrow(/Note changed/)
  expect((await db.query('select * from public.care_note_revisions where entity_id=$1', [id])).rows).toEqual([])
  await actAs(owner)
  await db.query(amend, [patient, id, 'Amended fictional note', null])
  expect((await db.query('select id from public.observations where id=$1', [id])).rows).toEqual([])
  expect((await db.query('select action,previous_note from public.care_note_revisions where entity_id=$1 order by changed_at', [id])).rows)
    .toEqual([{ action: 'amend', previous_note: 'Fictional note' }, { action: 'remove', previous_note: 'Amended fictional note' }])
  const record = (await db.query<{ id: string }>(
    "insert into public.medical_records(patient_id,title,record_type,notes) values($1,'Fixture summary','Report','Fictional note') returning id", [patient])).rows[0].id
  await db.query("select public.correct_care_note($1,'medical_records',$2,'Fictional note',null)", [patient, record])
  expect((await db.query('select notes from public.medical_records where id=$1', [record])).rows).toEqual([{ notes: null }])
})

it('imports drafts atomically for owners and tolerates identical retries', async () => {
  const payload = {
    format: 'sevasetu-patient', version: 1,
    profile: { conditions: 'Fixture profile' },
    medical_records: [{ title: 'Imported fixture', record_type: 'Report', record_date: '2027-01-02' }],
    medication_schedules: [{
      name: 'Fictional draft medicine', dose: 'Fixture amount', route: 'Fixture route', schedule_type: 'fixed',
      times_local: ['08:00'], timezone: 'Asia/Kolkata', starts_on: '2027-01-02', verified_at: '2027-01-02T00:00:00Z',
    }],
    diet_plans: [{ description: 'Fictional draft feed', scheduled_time: '08:00' }],
  }
  const run = 'select public.import_patient_transfer($1,$2::jsonb) as imported'
  await actAs(caregiver)
  await expect(db.query(run, [patient, JSON.stringify(payload)])).rejects.toThrow(/owner/)
  await actAs(owner)
  const invalid = { ...payload, appointments: [{ title: 'Invalid fixture appointment', starts_at: 'invalid' }] }
  await expect(db.query(run, [patient, JSON.stringify(invalid)])).rejects.toThrow()
  expect((await db.query("select title from public.medical_records where title='Imported fixture'")).rows).toEqual([])
  expect((await db.query(run, [patient, JSON.stringify(payload)])).rows).toEqual([{ imported: true }])
  expect((await db.query(run, [patient, JSON.stringify(payload)])).rows).toEqual([{ imported: false }])
  expect((await db.query("select name,verified_at,verified_by from public.medication_schedules where name='Fictional draft medicine'")).rows)
    .toEqual([{ name: 'Fictional draft medicine', verified_at: null, verified_by: null }])
  expect((await db.query("select description,verified_at from public.diet_plans where description='Fictional draft feed'")).rows)
    .toEqual([{ description: 'Fictional draft feed', verified_at: null }])
  expect((await db.query('select conditions from public.patients where id=$1', [patient])).rows).toEqual([{ conditions: 'Fixture profile' }])
  const correction = { ...payload, profile: { conditions: 'Do not overwrite' } }
  await db.query(run, [patient, JSON.stringify(correction)])
  expect((await db.query('select conditions from public.patients where id=$1', [patient])).rows).toEqual([{ conditions: 'Fixture profile' }])
  expect((await db.query("select title from public.medical_records where title='Imported fixture'")).rows).toHaveLength(1)
})

it('audits text corrections, rejects stale edits, and protects required and verified fields', async () => {
  await actAs(caregiver)
  const record = (await db.query<{ id: string }>(
    "insert into public.medical_records(patient_id,title,record_type,notes) values($1,'Initial fixture','Report','Optional fixture') returning id", [patient])).rows[0].id
  const amend = 'select public.correct_saved_text($1,$2,$3,$4::jsonb,$5::jsonb)'
  const args = (target: string, id: string, original: object, next: object) =>
    [patient, target, id, JSON.stringify(original), JSON.stringify(next)]
  await actAs(viewer)
  await expect(db.query(amend, args('medical_records', record, { title: 'Initial fixture' }, { title: 'Denied' }))).rejects.toThrow(/access denied/)
  await actAs(outsider)
  await expect(db.query(amend, args('medical_records', record, { title: 'Initial fixture' }, { title: 'Denied' }))).rejects.toThrow(/access denied/)
  await actAs(caregiver)
  await expect(db.query(amend, args('medical_records', record, { title: 'Initial fixture' }, { title: null }))).rejects.toThrow(/required/)
  await expect(db.query(amend, args('medical_records', record, { patient_id: patient }, { patient_id: null }))).rejects.toThrow(/Invalid text field/)
  await db.query(amend, args('medical_records', record, { title: 'Initial fixture', notes: 'Optional fixture' },
    { title: 'Corrected fixture', notes: null }))
  await expect(db.query(amend, args('medical_records', record, { title: 'Initial fixture' }, { title: 'Stale edit' }))).rejects.toThrow(/Text changed/)
  expect((await db.query('select title,notes from public.medical_records where id=$1', [record])).rows)
    .toEqual([{ title: 'Corrected fixture', notes: null }])
  expect((await db.query('select previous_values from public.saved_text_revisions where entity_id=$1', [record])).rows).toEqual([])
  await actAs(owner)
  expect((await db.query('select previous_values from public.saved_text_revisions where entity_id=$1', [record])).rows)
    .toEqual([{ previous_values: { title: 'Initial fixture', notes: 'Optional fixture' } }])
  const plan = (await db.query<{ id: string }>(`
    insert into public.diet_plans(patient_id,description,scheduled_time,instructions,verified_at)
    values($1,'Verified fixture','08:00','Fixture instructions',now()) returning id
  `, [patient])).rows[0].id
  await expect(db.query(amend, args('diet_plans', plan, { instructions: 'Fixture instructions' }, { instructions: null })))
    .rejects.toThrow(/current state/)
})

it('limits invitation acceptance to the confirmed email and prevents reuse after revocation', async () => {
  const create = "select public.create_caregiver_invitation($1,'Fixture-3@example.test','viewer',false) as token"
  const accept = 'select public.accept_caregiver_invitation($1)'
  await actAs(caregiver)
  await expect(db.query(create, [patient])).rejects.toThrow(/Access denied/)
  await actAs(owner)
  await db.query('select public.revoke_caregiver($1,$2)', [patient, outsider])
  const first = (await db.query<{ token: string }>(create, [patient])).rows[0].token
  const second = (await db.query<{ token: string }>(create, [patient])).rows[0].token
  await actAs(viewer)
  await expect(db.query(accept, [second])).rejects.toThrow(/unavailable/)
  await actAs(outsider)
  await expect(db.query(accept, [first])).rejects.toThrow(/expired/)
  await db.query(accept, [second])
  await db.query(accept, [second])
  expect((await db.query('select role,finance_access from public.patient_members where patient_id=$1 and user_id=$2', [patient, outsider])).rows)
    .toEqual([{ role: 'viewer', finance_access: false }])
  await actAs(owner)
  const third = (await db.query<{ token: string }>(create, [patient])).rows[0].token
  await db.query('select public.revoke_caregiver($1,$2)', [patient, outsider])
  await actAs(outsider)
  await expect(db.query(accept, [second])).rejects.toThrow(/unavailable/)
  await expect(db.query(accept, [third])).rejects.toThrow(/expired/)
})

it('confirms an owner draft only when the reviewed text matches and the dates do not overlap', async () => {
  await actAs(owner)
  const plan = {
    name: 'Fixture confirmation medicine', dose: 'Fixture', route: 'Fixture', schedule_type: 'fixed',
    times_local: ['08:00:00'], timezone: 'Asia/Kolkata', instructions: null,
  }
  const draft = async () => (await db.query<{ id: string }>(`
    insert into public.medication_schedules(patient_id,name,dose,route,schedule_type,times_local,starts_on)
    values($1,$2,'Fixture','Fixture','fixed',array['08:00'::time],'2027-01-01') returning id
  `, [patient, plan.name])).rows[0].id
  const id = await draft()
  const confirm = 'select public.confirm_medication_draft($1,$2,$3,$4,$5::jsonb)'
  const args = [patient, id, '2027-02-01', '2027-02-07', JSON.stringify(plan)]
  await actAs(caregiver)
  await expect(db.query(confirm, args)).rejects.toThrow(/Access denied/)
  await actAs(owner)
  await expect(db.query(confirm, [...args.slice(0, 4), JSON.stringify({ ...plan, dose: 'Stale' })])).rejects.toThrow(/Draft changed/)
  await db.query(confirm, args)
  const dose = (await db.query<{ id: string }>("select public.create_dose($1,'2027-02-01T08:00:00+05:30') as id", [id])).rows[0].id
  await db.query('select public.claim_dose($1)', [dose])
  await db.query("select public.finish_dose($1,'given')", [dose])
  expect((await db.query('select status from public.dose_occurrences where id=$1', [dose])).rows).toEqual([{ status: 'given' }])
  await expect(db.query(confirm, [patient, await draft(), ...args.slice(2)])).rejects.toThrow(/Overlapping/)
})

it('archives a health record for the patient owner and retains its attachments', async () => {
  await actAs(owner)
  const { rows: [{ id }] } = await db.query<{ id: string }>(
    "insert into public.medical_records(patient_id,title,record_type) values($1,'Archive fixture','Report') returning id", [patient])
  await db.query("insert into public.documents(patient_id,record_id,filename,object_path) values($1,$2,'fixture.pdf',$3)", [
    patient, id, patient + '/archive-fixture.pdf',
  ])
  const remove = "select public.archive_care_item($1,'medical_record',$2,'Fixture removal')"
  await actAs(caregiver)
  await expect(db.query(remove, [patient, id])).rejects.toThrow(/Access denied/)
  await actAs(owner)
  await db.query(remove, [patient, id])
  expect((await db.query('select id from public.medical_records where id=$1 and archived_at is null', [id])).rows).toEqual([])
  expect((await db.query('select filename from public.documents where record_id=$1', [id])).rows).toEqual([{ filename: 'fixture.pdf' }])
})

it('amends and voids expenses with an audit trail and keeps event balances consistent', async () => {
  await actAs(owner)
  await db.query("select public.set_caregiver($1,$2,'caregiver',true)", [patient, caregiver])
  await actAs(caregiver)
  const standalone = '00000000-0000-4000-8000-000000000200'
  await db.query("select public.record_expense($1,$2,null,'Fixture pharmacy bill','Pharmacy',10000,current_date,false,'Fixture payer',null,'{}','{}')", [standalone, patient])
  await expect(db.query('select public.amend_expense($1,$2,0,current_date,null,null,null)', [patient, standalone])).rejects.toThrow(/Invalid expense/)
  await db.query('select public.amend_expense($1,$2,12550,current_date,null,null,null)', [patient, standalone])
  expect((await db.query('select amount_paise from public.expenses where id=$1', [standalone])).rows).toEqual([{ amount_paise: 12550 }])
  await expect(db.query("select public.void_expense($1,$2,'  ')", [patient, standalone])).rejects.toThrow(/reason/)
  await db.query("select public.void_expense($1,$2,'Entered twice')", [patient, standalone])
  await expect(db.query('select public.amend_expense($1,$2,500,current_date,null,null,null)', [patient, standalone])).rejects.toThrow(/unavailable/)
  expect((await db.query('select action,previous->>\'amount_paise\' as before,reason from public.expense_revisions where expense_id=$1 order by changed_at,action', [standalone])).rows)
    .toEqual([{ action: 'amended', before: '10000', reason: null }, { action: 'voided', before: '12550', reason: 'Entered twice' }])

  await actAs(outsider)
  await expect(db.query('select public.amend_expense($1,$2,500,current_date,null,null,null)', [patient, standalone])).rejects.toThrow(/Access denied/)

  await actAs(owner)
  const event = (await db.query<{ id: string }>("select public.create_expense_event($1,'Synthetic amend event',current_date,null) as id", [patient])).rows[0].id
  await db.query("select public.add_expense_participant($1,$2,'Participant A'), public.add_expense_participant($1,$2,'Participant B')", [patient, event])
  const [payer, debtor] = (await db.query<{ id: string }>('select id from public.expense_participants where event_id=$1 order by name', [event])).rows.map(row => row.id)
  const shared = '00000000-0000-4000-8000-000000000201'
  await db.query("select public.record_expense($1,$2,$3,'Fixture room','Hospital',10100,current_date,false,null,$4,$5,$6)", [shared, patient, event, payer, [payer, debtor], [5050, 5050]])
  const balances = () => db.query('select balance from public.expense_balances($1,$2) order by balance', [patient, event])

  await actAs(caregiver)
  await expect(db.query('select public.amend_expense($1,$2,20000,current_date,$3,$4,$5)', [patient, shared, payer, [payer, debtor], [10000, 10000]])).rejects.toThrow(/Access denied/)

  await actAs(owner)
  await expect(db.query('select public.amend_expense($1,$2,20000,current_date,$3,$4,$5)', [patient, shared, payer, [payer, debtor], [10000, 9999]])).rejects.toThrow(/allocation/)
  await db.query('select public.amend_expense($1,$2,20000,current_date,$3,$4,$5)', [patient, shared, payer, [payer, debtor], [10000, 10000]])
  expect((await balances()).rows).toEqual([{ balance: '-10000' }, { balance: '10000' }])

  const settlement = '00000000-0000-4000-8000-000000000202'
  await db.query('select public.record_settlement($1,$2,$3,$4,$5,4000)', [settlement, patient, event, debtor, payer])
  await expect(db.query("select public.void_expense($1,$2,'Wrong event')", [patient, shared])).rejects.toThrow(/Reverse the recorded settlements/)
  await db.query('select public.reverse_settlement($1,$2,$3)', [patient, event, settlement])
  await db.query("select public.void_expense($1,$2,'Wrong event')", [patient, shared])
  expect((await balances()).rows).toEqual([{ balance: '0' }, { balance: '0' }])
  await db.query('select public.close_expense_event($1,$2)', [patient, event])
  await expect(db.query('select public.amend_expense($1,$2,5,current_date,$3,$4,$5)', [patient, shared, payer, [payer], [5]])).rejects.toThrow(/unavailable|closed/)

  await db.query("select public.set_caregiver($1,$2,'caregiver',false)", [patient, caregiver])
})

it('lets a caregiver prepare the day and tick a dose as given exactly once', async () => {
  await actAs(owner)
  const schedule = (await db.query<{ id: string }>(`
    insert into public.medication_schedules(patient_id,name,dose,route,schedule_type,times_local,starts_on,verified_at,verified_by)
    values($1,'Fictional tick medicine','Fixture quantity','Fixture route','fixed',array['08:00'::time,'20:00'::time],'2028-03-01',now(),auth.uid())
    returning id
  `, [patient])).rows[0].id

  await actAs(outsider)
  await expect(db.query('select public.prepare_doses($1,$2)', [patient, '2028-03-01'])).rejects.toThrow(/Access denied/)

  await actAs(caregiver)
  expect((await db.query('select public.prepare_doses($1,$2) as made', [patient, '2028-03-01'])).rows[0]).toMatchObject({ made: expect.any(Number) })
  const doses = () => db.query<{ id: string; status: string }>('select id,status from public.dose_occurrences where schedule_id=$1 order by scheduled_at', [schedule])
  expect((await doses()).rows.map(row => row.status)).toEqual(['pending', 'pending'])
  await db.query('select public.prepare_doses($1,$2)', [patient, '2028-03-01'])
  expect((await doses()).rows).toHaveLength(2)
  await db.query('select public.prepare_doses($1,$2)', [patient, '2028-02-29'])
  expect((await doses()).rows).toHaveLength(2)

  const [morning] = (await doses()).rows
  const competing = await Promise.allSettled([
    db.query('select public.give_dose($1)', [morning.id]),
    db.query('select public.give_dose($1)', [morning.id]),
  ])
  expect(competing.map(result => result.status).sort()).toEqual(['fulfilled', 'rejected'])
  expect((await db.query('select status,claimed_by from public.dose_occurrences where id=$1', [morning.id])).rows).toEqual([{ status: 'given', claimed_by: caregiver }])
  expect((await db.query<{ status: string }>('select status from public.dose_logs where occurrence_id=$1', [morning.id])).rows.map(row => row.status).sort())
    .toEqual(['claimed', 'given'])
  await expect(db.query('select public.give_dose($1)', [morning.id])).rejects.toThrow(/already recorded/)
  await actAs(outsider)
  const [, evening] = (await doses()).rows
  await expect(db.query('select public.give_dose($1)', [evening?.id ?? morning.id])).rejects.toThrow(/unavailable|access denied/i)
})
