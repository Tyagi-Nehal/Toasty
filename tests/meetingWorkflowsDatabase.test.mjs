import test from 'node:test'
import assert from 'node:assert/strict'
import { productionDatabase } from './helpers/productionDatabase.mjs'

test('member SAA booking, uncapped default pairs, chronological labels, and assignment-scoped speech declarations enforce live-style permissions', async () => {
  const db=await productionDatabase()
  try {
    await db.exec(`insert into clubs(id,name,status,president_email,meeting_day,meeting_time,timezone) values
      ('workflow-a','Workflows A','approved','president@example.invalid','Thursday','5:00 PM','UTC'),
      ('workflow-b','Workflows B','approved','other@example.invalid','Thursday','5:00 PM','UTC');
      insert into president_verifications(name,email,status) values('President','president@example.invalid','approved');
      insert into excom_appointments(role,name,email,appointed_by_email,club_id) values('VPE','VPE','vpe@example.invalid','president@example.invalid','workflow-a');
      insert into member_signups(name,email,status,club_id) values('Speaker','speaker@example.invalid','approved','workflow-a'),('Evaluator','evaluator@example.invalid','approved','workflow-a'),('Unrelated','unrelated@example.invalid','approved','workflow-a'),('Other','othermember@example.invalid','approved','workflow-b');
      insert into members(name,email,club_id,is_active,membership_end) values('Speaker','speaker@example.invalid','workflow-a',true,current_date+365),('Unrelated','unrelated@example.invalid','workflow-a',true,current_date+365),('Other','othermember@example.invalid','workflow-b',true,current_date+365);
      insert into club_configurations(club_id,booking_meeting_count,regular_meeting_day,regular_meeting_time) values('workflow-a',4,'Thursday','17:00');
      insert into meetings(club_id,label,meeting_date) values('workflow-a','Meeting 37',current_date+7),('workflow-a','Meeting 42',current_date+14),('workflow-a','Linkers Meeting',current_date+21),('workflow-a','Meeting 44',current_date+28),('workflow-b','Other meeting',current_date+7);
      insert into meeting_role_assignments(meeting_id,club_id,role_id,status,taken_by_name,taken_by_email)
        select id,club_id,'speaker-1','taken','Speaker','speaker@example.invalid' from meetings where label='Meeting 37';
      insert into meeting_role_assignments(meeting_id,club_id,role_id,status,taken_by_name,taken_by_email)
        select id,club_id,'evaluator-1','taken','Evaluator','evaluator@example.invalid' from meetings where label='Meeting 37';
      insert into meeting_role_assignments(meeting_id,club_id,role_id,status)
        select id,club_id,role,'open' from meetings cross join(values('saa'),('po')) roles(role) where label='Meeting 37';
      insert into pathway_enrollments(club_id,member_id,path_name,updated_by)
        select club_id,id,'Presentation Mastery','vpe@example.invalid' from members;
    `)
    const mid=(await db.query("select id from meetings where label='Meeting 37'")).rows[0].id
    const path=(await db.query("select id from pathway_enrollments where club_id='workflow-a'")).rows[0].id
    const foreignPath=(await db.query("select id from pathway_enrollments where club_id='workflow-b'")).rows[0].id
    async function identity(email,role='authenticated') {
      await db.exec('reset role')
      await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:'00000000-0000-4000-8000-000000000001',email,role})])
      await db.exec('set role '+role)
    }
    await identity('unrelated@example.invalid')
    await db.query("update meeting_role_assignments set status='taken',taken_by_name='Unrelated',taken_by_email='unrelated@example.invalid' where meeting_id=$1 and role_id='saa'",[mid])
    assert.equal((await db.query("select status from meeting_role_assignments where meeting_id=$1 and role_id='saa'",[mid])).rows[0].status,'taken')
    await db.query("select save_saa_agenda_details($1,'Online','https://example.invalid/meeting','')",[mid])
    assert.equal((await db.query("select meeting_link from agendas where meeting_id=$1",[mid])).rows[0].meeting_link,'https://example.invalid/meeting')
    await identity('speaker@example.invalid')
    const save=(enrollment=path,level=1,project=3)=>db.query("select save_meeting_speech($1,'speaker-1',$2,$3,$4)",[mid,enrollment,level,project])
    await save()
    await assert.rejects(save(foreignPath),/your enrolled pathways/)
    await assert.rejects(save(path,6),/Level 1–5/)
    await assert.rejects(save(path,1,0),/positive project/)
    assert.equal(Number((await db.query('select * from get_meeting_speeches($1)',[mid])).rows[0].project_number),3)
    await save(path,1,4.1)
    await assert.rejects(save(path,1,'NaN'),/meeting_speeches_project_number_max/)
    await assert.rejects(db.query('select * from meeting_speeches'),/permission denied/)
    await identity('evaluator@example.invalid')
    const [speech] = (await db.query('select * from get_meeting_speeches($1)',[mid])).rows
    assert.equal(speech.path_name,'Presentation Mastery')
    assert.equal(Number(speech.project_number),4.1)
    await assert.rejects(save(),/assigned speaker/)
    await assert.rejects(db.query("select save_saa_agenda_details($1,'Online','https://example.invalid/other','')",[mid]),/Only the SAA/)
    await identity('unrelated@example.invalid')
    assert.equal((await db.query('select * from get_meeting_speeches($1)',[mid])).rows.length,0)
    await identity('othermember@example.invalid')
    assert.equal((await db.query('select * from get_meeting_speeches($1)',[mid])).rows.length,0)
    await assert.rejects(save(),/unavailable/)
    await identity('vpe@example.invalid')
    assert.equal((await db.query('select * from get_meeting_speeches()')).rows.length,1)
    await db.query("update meetings set label='Meeting 38' where id=$1",[mid])
    assert.deepEqual((await db.query("select label from meetings where club_id='workflow-a' order by meeting_date")).rows.map(r=>r.label),['Meeting 38','Meeting 39','Linkers Meeting','Meeting 40'])
    await db.query("update meetings set label='Club anniversary' where id=$1",[mid])
    assert.deepEqual((await db.query("select label from meetings where club_id='workflow-a' order by meeting_date")).rows.map(r=>r.label),['Club anniversary','Meeting 39','Linkers Meeting','Meeting 40'])
    await db.query("select save_club_configurations(5,'Thursday','17:00',9)")
    const newest=(await db.query("select id from meetings where club_id='workflow-a' and automatically_scheduled order by meeting_date desc limit 1")).rows[0].id
    assert.equal((await db.query("select count(*)::int n from meeting_role_assignments where meeting_id=$1 and role_id ~ '^(speaker|evaluator)-'",[newest])).rows[0].n,18)
    assert.equal((await db.query("select status from meeting_role_assignments where meeting_id=$1 and role_id='saa'",[newest])).rows[0].status,'open')
    await db.exec('reset role')
    await db.query("update meeting_role_assignments set taken_by_email='replacement@example.invalid' where meeting_id=$1 and role_id='speaker-1'",[mid])
    await identity('evaluator@example.invalid')
    assert.equal((await db.query('select * from get_meeting_speeches($1)',[mid])).rows.length,0)
    await db.exec('reset role')
    await db.query("update meeting_role_assignments set taken_by_email='speaker@example.invalid' where meeting_id=$1 and role_id='speaker-1'",[mid])
    await db.query('update meetings set cancelled=true where id=$1',[mid])
    await identity('speaker@example.invalid')
    assert.equal((await db.query('select * from get_meeting_speeches($1)',[mid])).rows.length,0)
    await assert.rejects(save(),/unavailable/)
    await identity('speaker@example.invalid','anon')
    await assert.rejects(save(),/permission denied/)
    await assert.rejects(db.query('select * from get_meeting_speeches()'),/permission denied/)
  } finally {await db.close()}
})
