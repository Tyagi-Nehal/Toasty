import test from 'node:test'
import assert from 'node:assert/strict'
import { productionDatabase } from './helpers/productionDatabase.mjs'

test('guest invitations enforce meeting-only reads in RLS, VPE-only assignment, verified identity, and immediate revocation', async()=>{
 const db=await productionDatabase()
 try{
  await db.exec(`insert into clubs(id,name,status,president_email,meeting_day,meeting_time,timezone) values
    ('guest-a','Guest Club A','approved','president@example.invalid','Thursday','17:00','UTC'),('guest-b','Guest Club B','approved','otherpresident@example.invalid','Thursday','17:00','UTC');
    insert into president_verifications(name,email,status) values('President','president@example.invalid','approved');
    insert into excom_appointments(role,name,email,appointed_by_email,club_id) values('VPE','VPE','vpe@example.invalid','president@example.invalid','guest-a');
    insert into auth.users(id,email,email_confirmed_at) values
      ('00000000-0000-4000-8000-000000000001','guest@example.invalid',now()),
      ('00000000-0000-4000-8000-000000000002','evaluator@example.invalid',now()),
      ('00000000-0000-4000-8000-000000000003','unconfirmed@example.invalid',null),
      ('00000000-0000-4000-8000-000000000004','uninvited@example.invalid',now()),
      ('00000000-0000-4000-8000-000000000005','vpe@example.invalid',now());
    insert into meetings(club_id,label,meeting_date) values('guest-a','Invited meeting',current_date+7),('guest-a','Hidden meeting',current_date+14),('guest-b','Another invitation',current_date+7);
    insert into agendas(meeting_id,club_id,theme) select id,club_id,label||' theme' from meetings;
    insert into meeting_role_assignments(meeting_id,club_id,role_id,status,taken_by_name,taken_by_email)
      select id,club_id,'saa','auto','Invited Guest','guest@example.invalid' from meetings;
    insert into meeting_role_assignments(meeting_id,club_id,role_id,status,taken_by_name,taken_by_email)
      select id,club_id,'speaker-1','auto','Invited Guest','guest@example.invalid' from meetings where label='Invited meeting';
    insert into meeting_role_assignments(meeting_id,club_id,role_id,status,taken_by_name,taken_by_email)
      select id,club_id,'evaluator-1','auto','Evaluator','evaluator@example.invalid' from meetings where label='Invited meeting';
    insert into moms(meeting_id,club_id,content) select id,club_id,'{}' from meetings;
    insert into attendance(meeting_id,club_id,member_name,member_email,present) select id,club_id,'Attendee','attendee@example.invalid',true from meetings;
    insert into meeting_photos(meeting_id,club_id,photos) select id,club_id,'[]' from meetings;
    insert into club_configurations(club_id) values('guest-a'),('guest-b');
    insert into feedback(club_id,subject,message) values('guest-a','Private','Not guest meeting content');
    insert into meeting_guests(meeting_id,club_id,designation,name,email)
      select id,club_id,'Guest','Invited Guest','guest@example.invalid' from meetings where label<>'Hidden meeting';
    insert into meeting_guests(meeting_id,club_id,designation,name,email)
      select id,club_id,'TM','Evaluator','evaluator@example.invalid' from meetings where label='Invited meeting';
    insert into meeting_guests(meeting_id,club_id,designation,name,email)
      select id,club_id,'Guest','Unconfirmed','unconfirmed@example.invalid' from meetings where label='Invited meeting';`)
  const invited=(await db.query("select id from meetings where label='Invited meeting'")).rows[0].id
  const hidden=(await db.query("select id from meetings where label='Hidden meeting'")).rows[0].id
  const foreign=(await db.query("select id from meetings where label='Another invitation'")).rows[0].id
  async function identity(n,email,role='authenticated'){
   await db.exec('reset role')
   await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`,email,role,user_metadata:{invited:true,clubId:'guest-a'}})])
   await db.exec('set role '+role)
  }
  await identity(1,'guest@example.invalid')
  assert.equal((await db.query('select current_club_id() cid')).rows[0].cid,null,'invitation must not manufacture club membership')
  assert.deepEqual((await db.query('select id from meetings order by id')).rows.map(r=>r.id),[invited,foreign])
  assert.equal((await db.query('select * from get_my_meeting_invitations()')).rows.length,2)
  assert.equal((await db.query('select * from meeting_role_assignments where meeting_id=$1',[hidden])).rows.length,0)
  assert.equal((await db.query('select * from agendas where meeting_id=$1',[hidden])).rows.length,0)
  assert.equal((await db.query('select * from agendas')).rows.length,2)
  const displayNames=(await db.query('select * from get_meeting_guest_role_names($1)',[invited])).rows
  assert.equal(displayNames.find((row)=>row.role_id==='speaker-1').designation,'Guest')
  assert.ok(displayNames.every((row)=>!('email' in row)))
  assert.equal((await db.query('select * from get_meeting_guest_role_names($1)',[hidden])).rows.length,0)
  for(const table of ['moms','attendance','meeting_photos']){
    assert.equal((await db.query(`select * from ${table}`)).rows.length,2,table+' must be invitation-scoped')
    assert.equal((await db.query(`select * from ${table} where meeting_id=$1`,[hidden])).rows.length,0)
  }
  assert.equal((await db.query("update moms set content='{}' where meeting_id=$1 returning meeting_id",[invited])).rows.length,0)
  assert.equal((await db.query("update attendance set present=false where meeting_id=$1 returning meeting_id",[invited])).rows.length,0)
  assert.equal((await db.query("update meeting_photos set photos='[]' where meeting_id=$1 returning meeting_id",[invited])).rows.length,0)
  assert.equal((await db.query('select * from feedback')).rows.length,0)
  assert.equal((await db.query('select * from club_configurations')).rows.length,0)
  assert.equal((await db.query('select * from meeting_guests')).rows.length,2,'guest must not see other guests email addresses')
  await assert.rejects(db.query("insert into meeting_guests(meeting_id,club_id,designation,name,email) values($1,'guest-a','Guest','Self','guest@example.invalid')",[hidden]),/row-level security/)
  assert.equal((await db.query("update meeting_role_assignments set taken_by_email='guest@example.invalid' where meeting_id=$1 returning id",[invited])).rows.length,0,'VPE assigns guests; guests cannot claim roles')
  assert.equal((await db.query("update agendas set theme='Unapproved full draft' where meeting_id=$1 returning id",[invited])).rows.length,0)
  await db.query("select save_saa_agenda_details($1,'Online','https://example.invalid/guest','')",[invited])
  await assert.rejects(db.query("select save_saa_agenda_details($1,'Online','https://example.invalid/hidden','')",[hidden]),/unavailable/)
  await db.query('select save_my_introduction($1)',['Guest introduction'])
  assert.equal((await db.query('select get_my_introduction() intro')).rows[0].intro,'Guest introduction')
  await db.query("select save_meeting_speech_title($1,'speaker-1','Guest speech title')",[invited])
  await db.query("select save_guest_meeting_speech($1,'speaker-1','Dynamic Leadership',2,4.2)",[invited])
  assert.equal(Number((await db.query('select * from get_meeting_speeches($1)',[invited])).rows[0].project_number),4.2)
  await identity(2,'evaluator@example.invalid')
  const [briefing] = (await db.query('select * from get_meeting_role_briefing($1)',[invited])).rows
  assert.equal(briefing.speech_title,'Guest speech title')
  assert.equal(Number(briefing.project_number),4.2)
  assert.equal((await db.query('select * from get_meeting_speeches($1)',[invited])).rows[0].path_name,'Dynamic Leadership')
  await assert.rejects(db.query("select save_guest_meeting_speech($1,'speaker-1','Other path',1,1)",[invited]),/assigned speaker/)
  await assert.rejects(db.query("select save_saa_agenda_details($1,'Online','https://example.invalid/other','')",[invited]),/Only the SAA/)
  await identity(4,'guest@example.invalid')
  assert.equal((await db.query('select * from meetings')).rows.length,0,'forged email/metadata cannot override trusted Auth identity')
  await identity(3,'unconfirmed@example.invalid')
  assert.equal((await db.query('select * from get_my_meeting_invitations()')).rows.length,0)
  assert.equal((await db.query('select * from meetings')).rows.length,0)
  await identity(5,'vpe@example.invalid')
  await assert.rejects(db.query("insert into meeting_guests(meeting_id,club_id,designation,name,email) values($1,'guest-a','DTM','Foreign','foreign@example.invalid')",[foreign]),/row-level security/)
  await db.query("update meeting_guests set revoked_at=now() where meeting_id=$1 and email='guest@example.invalid'",[invited])
  await identity(1,'guest@example.invalid')
  assert.deepEqual((await db.query('select id from meetings')).rows.map(r=>r.id),[foreign])
  for(const table of ['moms','attendance','meeting_photos'])assert.equal((await db.query(`select * from ${table} where meeting_id=$1`,[invited])).rows.length,0,'revocation must close '+table)
  assert.equal((await db.query('select * from get_meeting_role_briefing($1)',[invited])).rows.length,0)
  await assert.rejects(db.query("select save_meeting_speech_title($1,'speaker-1','Revoked title')",[invited]),/unavailable/)
  assert.equal((await db.query('select * from get_meeting_speeches($1)',[invited])).rows.length,0)
  await assert.rejects(db.query("select save_saa_agenda_details($1,'Online','https://example.invalid/revoked','')",[invited]),/unavailable/)
  await identity(1,'guest@example.invalid','anon')
  await assert.rejects(db.query('select * from get_my_meeting_invitations()'),/permission denied/)
  await assert.rejects(db.query('select * from meeting_guests'),/permission denied/)
 }finally{await db.close()}
})
