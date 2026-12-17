import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { productionDatabase } from './helpers/productionDatabase.mjs'

test('only a current speaker can attach a PDF and only that speaker and the paired evaluator can read it', async () => {
  const db = await productionDatabase()
  try {
    await db.exec(`
      create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      alter table storage.objects add column version text, add column owner_id text default (auth.uid()::text);
      create unique index on storage.objects(bucket_id, name);
      grant select on storage.objects to anon;
    `)
    await db.exec(await readFile(new URL('../supabase/migrations/20261216211756_meeting_evaluation_forms.sql', import.meta.url), 'utf8'))
    await db.exec(await readFile(new URL('../supabase/migrations/20261217100546_completed_evaluation_forms.sql', import.meta.url), 'utf8'))
    await db.exec(await readFile(new URL('../supabase/migrations/20261217101533_completed_evaluation_notifications.sql', import.meta.url), 'utf8'))
    await db.exec(await readFile(new URL('../supabase/migrations/20261217102818_pathway_meeting_speech_records.sql', import.meta.url), 'utf8'))
    const { rows: [bucket] } = await db.query("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'evaluation-forms'")
    assert.deepEqual(bucket, { public: false, file_size_limit: 6291456, allowed_mime_types: ['application/pdf'] })

    await db.exec(`
      insert into clubs(id, name, status, president_email, timezone)
      values ('forms', 'Forms', 'approved', 'president@example.invalid', 'UTC'),
             ('foreign', 'Foreign', 'approved', 'other@example.invalid', 'UTC');
      insert into meetings(club_id, label, meeting_date) values ('forms', 'Meeting 1', current_date + 1);
    `)
    const { rows: [{ id: meetingId }] } = await db.query("select id from meetings where club_id = 'forms'")
    const people = ['speaker', 'paired', 'other-evaluator', 'member', 'foreign', 'replacement', 'other-speaker', 'guest-speaker', 'president']
    const ids = Object.fromEntries(people.map((name, index) => [name, `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`]))
    const email = (person) => person + '@example.invalid'

    for (const person of people) {
      await db.query('insert into auth.users(id, email, email_confirmed_at) values ($1, $2, now())', [ids[person], email(person)])
      if (!['paired', 'guest-speaker'].includes(person)) {
        await db.query("insert into member_signups(name, email, status, club_id) values ($1, $2, 'approved', $3)",
          [person, email(person), person === 'foreign' ? 'foreign' : 'forms'])
      }
    }
    for (const guest of ['paired', 'guest-speaker']) {
      await db.query("insert into meeting_guests(meeting_id, club_id, designation, name, email) values ($1, 'forms', 'Guest', $2, $3)",
        [meetingId, guest, email(guest)])
    }
    for (const [role, person] of Object.entries({
      'speaker-1': 'speaker', 'speaker-2': 'other-speaker', 'speaker-3': 'guest-speaker',
      'evaluator-1': 'paired', 'evaluator-2': 'other-evaluator',
    })) {
      await db.query(`insert into meeting_role_assignments(meeting_id, club_id, role_id, status, taken_by_name, taken_by_email)
        values ($1, 'forms', $2, 'taken', $3, $4)`, [meetingId, role, person, email(person)])
    }
    await db.query(`insert into meeting_guests(meeting_id, club_id, designation, name, email, revoked_at)
      values ($1, 'forms', 'Guest', 'speaker', $2, now())`, [meetingId, email('speaker')])
    const enrollmentId = '00000000-0000-4000-8000-000000000881'
    const { rows: [{ id: assignmentId }] } = await db.query(
      "select id from meeting_role_assignments where meeting_id = $1 and role_id = 'speaker-1'", [meetingId])
    const { rows: [{ id: memberId }] } = await db.query(
      "insert into members(club_id, name, email) values ('forms', 'Speaker', $1) returning id", [email('speaker')])
    await db.query(`insert into pathway_enrollments(id, club_id, member_id, path_name, current_level)
      values ($1, 'forms', $2, 'Dynamic Leadership', 2)`, [enrollmentId, memberId])
    await db.query(`insert into meeting_speeches(assignment_id, club_id, enrollment_id, speaker_email, level, project_number)
      values ($1, 'forms', $2, $3, 2, 4.2)`, [assignmentId, enrollmentId, email('speaker')])
    await db.exec(`create trigger validate_pathway_entry before insert or update on public.pathway_entries
      for each row execute function public.validate_pathway_record()`)
    await db.query("insert into meeting_speech_titles(assignment_id,speaker_email,title) values ($1,$2,'My Speech')",
      [assignmentId, email('speaker')])

    async function signIn(person, dbRole = 'authenticated') {
      await db.exec('reset role')
      await db.query("select set_config('request.jwt.claims', $1, false)",
        [JSON.stringify({ sub: ids[person], email: person && email(person), role: dbRole })])
      await db.exec('set role ' + dbRole)
    }
    const path = (slot, person) => `${meetingId}/speaker-${slot}/${ids[person]}.pdf`
    const visible = async () => (await db.query("select name from storage.objects where bucket_id = 'evaluation-forms' order by name")).rows.map(({ name }) => name)
    const attach = (name) => db.query("insert into storage.objects(bucket_id, name) values ('evaluation-forms', $1)", [name])
    const completed = `completed/${meetingId}/speaker-1/${assignmentId}/${ids.speaker}/${ids.paired}.pdf`
    const roleForm = async (role) => (await db.query('select * from get_completed_evaluation_form($1, $2)', [meetingId, role])).rows
    const pathwayForms = async () => (await db.query('select * from get_my_pathway_evaluation_forms($1)', [enrollmentId])).rows
    const notices = async () => (await db.query("select meeting_id, message from agenda_notifications where kind = 'evaluation_submitted' order by id")).rows
    const pathwaySpeeches = async () => (await db.query('select * from get_pathway_meeting_speeches($1)', [enrollmentId])).rows
    const logSpeech = (level, kind = 'speech', project = 4.2) => db.query(`insert into pathway_entries
      (enrollment_id, club_id, member_id, level, kind, title, project_number)
      values ($1, 'forms', $2, $3, $4, 'Historical record', $5) returning id, self_reported`,
      [enrollmentId, memberId, level, kind, project])

    await signIn('speaker')
    const [meetingSpeech] = await pathwaySpeeches()
    assert.equal(meetingSpeech.meeting_id, meetingId)
    assert.equal(meetingSpeech.speech_title, 'My Speech')
    assert.equal(meetingSpeech.evaluation_path, null)
    assert.equal((await db.query('select id from pathway_entries')).rows.length, 0)
    assert.equal((await logSpeech(1)).rows[0].self_reported, true)
    const selfEntry = (await logSpeech(2)).rows[0]
    assert.equal(selfEntry.self_reported, true)
    await db.query("update pathway_entries set title = 'Updated' where id = $1", [selfEntry.id])
    await assert.rejects(logSpeech(3), /Choose Level 2 or earlier/)
    await assert.rejects(logSpeech(1, 'project'), /must be speeches/)
    await assert.rejects(logSpeech(1, 'speech', 0), /check constraint/)
    await assert.rejects(db.query("select save_meeting_speech($1, 'speaker-1', $2, 3, 4.2)", [meetingId, enrollmentId]), /Choose Level 2 or earlier/)
    await signIn('member')
    await assert.rejects(logSpeech(1), /only on your own pathway/)
    assert.deepEqual(await pathwaySpeeches(), [])
    await signIn('foreign')
    assert.deepEqual(await pathwaySpeeches(), [])
    await signIn('president')
    assert.equal((await pathwaySpeeches())[0].speech_title, 'My Speech')
    const officerEntry = (await logSpeech(3)).rows[0]
    assert.equal(officerEntry.self_reported, false)
    await signIn('speaker')
    assert.equal((await db.query("update pathway_entries set title = 'Other' where id = $1", [officerEntry.id])).affectedRows, 0)
    await attach(path(1, 'speaker'))
    await assert.rejects(attach(path(2, 'speaker')), /row-level security/)
    await assert.rejects(attach(path(1, 'other-speaker')), /row-level security/)
    await assert.rejects(attach('9223372036854775808/speaker-1/' + ids.speaker + '.pdf'), /row-level security/)
    await db.query(`insert into storage.objects(bucket_id, name) values ('evaluation-forms', $1)
      on conflict(bucket_id, name) do update set name = excluded.name`, [path(1, 'speaker')])
    assert.deepEqual(await visible(), [path(1, 'speaker')])

    await signIn('other-speaker')
    await attach(path(2, 'other-speaker'))
    assert.deepEqual(await visible(), [path(2, 'other-speaker')])
    await signIn('guest-speaker')
    await attach(path(3, 'guest-speaker'))
    assert.deepEqual(await visible(), [path(3, 'guest-speaker')])

    await signIn('paired')
    assert.deepEqual(await visible(), [path(1, 'speaker')])
    await assert.rejects(attach(path(1, 'paired')), /row-level security/)
    const attemptedUpdate = await db.query("update storage.objects set name = name where bucket_id = 'evaluation-forms'")
    assert.equal(attemptedUpdate.affectedRows, 0)
    await signIn('other-evaluator')
    assert.deepEqual(await visible(), [path(2, 'other-speaker')])
    for (const person of ['member', 'foreign', 'replacement']) {
      await signIn(person)
      assert.deepEqual(await visible(), [])
    }
    await signIn(null, 'anon')
    assert.deepEqual(await visible(), [])

    await signIn('speaker')
    assert.deepEqual(await roleForm('speaker-1'), [{ object_path: completed, uploaded: false }])
    await assert.rejects(attach(completed), /row-level security/)
    assert.deepEqual(await pathwayForms(), [])
    await signIn('paired')
    assert.deepEqual(await roleForm('evaluator-1'), [{ object_path: completed, uploaded: false }])
    await attach(completed)
    await db.query(`insert into storage.objects(bucket_id, name) values ('evaluation-forms', $1)
      on conflict(bucket_id, name) do update set name = excluded.name`, [completed])
    await assert.rejects(attach(completed.replace(ids.speaker, ids['other-speaker'])), /row-level security/)
    assert.deepEqual(await notices(), [])
    assert.deepEqual(await pathwayForms(), [])
    await signIn('other-evaluator')
    assert.deepEqual(await roleForm('evaluator-1'), [])
    assert.ok(!(await visible()).includes(completed))
    assert.deepEqual(await notices(), [])
    await signIn('speaker')
    assert.deepEqual(await roleForm('speaker-1'), [{ object_path: completed, uploaded: true }])
    assert.ok((await visible()).includes(completed))
    const [evaluation] = await pathwayForms()
    assert.equal(evaluation.object_path, completed)
    assert.equal(evaluation.level, 2)
    assert.equal(Number(evaluation.project_number), 4.2)
    assert.equal((await pathwaySpeeches())[0].evaluation_path, completed)
    await signIn('president')
    assert.equal((await pathwaySpeeches())[0].evaluation_path, null)
    await signIn('speaker')
    assert.deepEqual(await notices(), [{ meeting_id: meetingId, message: 'Your evaluator submitted your completed evaluation for Meeting 1.' }])
    await signIn('paired')
    await db.query("update storage.objects set version = 'replacement' where name = $1", [completed])
    await signIn('speaker')
    assert.deepEqual((await notices()).map(({ message }) => message), [
      'Your evaluator submitted your completed evaluation for Meeting 1.',
      'Your evaluator replaced your completed evaluation for Meeting 1.',
    ])

    await db.exec('reset role')
    await db.query("update meeting_role_assignments set taken_by_email = $1 where meeting_id = $2 and role_id = 'speaker-1'", [email('replacement'), meetingId])
    await signIn('paired')
    assert.deepEqual(await visible(), [])
    await signIn('replacement')
    await attach(path(1, 'replacement'))
    await signIn('paired')
    assert.deepEqual(await visible(), [path(1, 'replacement')])

    await db.exec('reset role')
    await db.query('update meeting_guests set revoked_at = now() where meeting_id = $1 and email = $2', [meetingId, email('paired')])
    await signIn('paired')
    assert.deepEqual(await visible(), [])
    await db.exec('reset role')
    await db.query('update meetings set cancelled = true where id = $1', [meetingId])
    await signIn('other-evaluator')
    assert.deepEqual(await visible(), [])
  } finally {
    await db.close()
  }
})
