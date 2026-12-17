import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { vpeFinalizationScore } from '../src/lib/points.js'
import { productionDatabase } from './helpers/productionDatabase.mjs'

test('VPE finalization uses the club start time and deducts two points per open or TBD slot', () => {
  const speaker = { status: 'taken', takenBy: 'Speaker' }
  const meeting = { date: '2026-12-17', time: '5:15 PM', timezone: 'Asia/Kolkata', roles: { 'speaker-1': speaker } }
  const deadline = '2026-12-16T23:45:00Z'
  assert.equal(vpeFinalizationScore(meeting, deadline), 20)
  assert.equal(vpeFinalizationScore(meeting, '2026-12-16T23:45:00.001Z'), 0)
  assert.equal(vpeFinalizationScore({ ...meeting, roles: {
    ...meeting.roles, 'evaluator-1': { status: 'auto', takenBy: 'TBD' }, tmod: { status: 'open' },
  } }, deadline), 16)
  assert.equal(vpeFinalizationScore({ ...meeting, cancelled: true }, deadline), 0)
  assert.equal(vpeFinalizationScore({ ...meeting, roles: {} }, deadline), 0)
})

test('SAA can edit meeting polls, VPE cannot, and repeated ExCom events are deduplicated', async () => {
  const db = await productionDatabase()
  try {
    await db.exec(await readFile(new URL('../supabase/migrations/20261217111931_rebalance_excom_points.sql', import.meta.url), 'utf8'))
    await db.exec(await readFile(new URL('../supabase/migrations/20261217113042_award_vpe_presiding_points.sql', import.meta.url), 'utf8'))
    await db.exec(`
      insert into clubs(id, name, status, president_email, timezone)
      values ('poll-club','Poll Club','approved','president@example.invalid','UTC'),
             ('another-club','Other Club','approved','other@example.invalid','UTC');
      insert into president_verifications(name, email, status) values ('President','president@example.invalid','approved');
      insert into excom_appointments(role,name,email,appointed_by_email,club_id)
      values ('SAA','SAA','saa@example.invalid','president@example.invalid','poll-club'),
             ('VPE','VPE','vpe@example.invalid','president@example.invalid','poll-club');
      insert into meetings(club_id,label,meeting_date)
      values ('poll-club','Meeting 1',current_date),('another-club','Meeting 2',current_date);
    `)
    const {rows:[{id: meetingId}]} = await db.query("select id from meetings where club_id = 'poll-club'")
    const {rows:[{id: otherId}]} = await db.query("select id from meetings where club_id = 'another-club'")
    async function signIn(role) {
      await db.exec('reset role')
      await db.query("select set_config('request.jwt.claims', $1, false)", [
        JSON.stringify({sub:'00000000-0000-4000-8000-000000004412',email:role+'@example.invalid'}),
      ])
      await db.exec('set role authenticated')
    }
    const createPoll = (id, clubId) => db.query("insert into polls(meeting_id,club_id,categories) values ($1,$2,'[]')", [id, clubId])
    await signIn('vpe')
    await assert.rejects(createPoll(meetingId, 'poll-club'), /row-level security/)
    await signIn('saa')
    await createPoll(meetingId, 'poll-club')
    await assert.rejects(createPoll(otherId, 'another-club'), /row-level security/)
    await signIn('vpe')
    assert.equal((await db.query('update polls set is_open = true')).affectedRows, 0)
    await signIn('president')
    assert.equal((await db.query('update polls set is_open = true')).affectedRows, 1)

    await db.exec('reset role')
    const award = (category, subject) => db.query(`
      insert into excom_points(club_id,role,email,meeting_id,category,points,subject_email)
      values ('poll-club','VPE','vpe@example.invalid',$1,$2,2,$3)`, [meetingId, category, subject])
    await award('manual_role_assignment', 'speaker-1')
    await award('manual_role_assignment', 'speaker-2')
    await assert.rejects(award('manual_role_assignment', 'speaker-1'), /duplicate key/)
    await award('meeting_photo_upload', 'batch-1')
    await award('meeting_photo_upload', 'batch-2')
    await assert.rejects(award('meeting_photo_upload', 'batch-1'), /duplicate key/)
    await award('vpe_meeting_presided', null)
    await assert.rejects(award('vpe_meeting_presided', null), /duplicate key/)
  } finally {
    await db.close()
  }
})
