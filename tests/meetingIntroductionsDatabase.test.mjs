import test from 'node:test'
import assert from 'node:assert/strict'
import { productionDatabase } from './helpers/productionDatabase.mjs'

test('introductions and speech titles follow the exact host matrix, preserve private projects, and deny foreign/revoked/reassigned callers',async()=>{
 const db=await productionDatabase()
 try{
  await db.exec(`insert into clubs(id,name,status,president_email,timezone) values('intro-a','Introductions','approved','president@example.invalid','UTC'),('intro-b','Foreign','approved','other@example.invalid','UTC');
    insert into meetings(club_id,label,meeting_date) values('intro-a','Meeting 1',current_date+7),('intro-b','Foreign',current_date+7);`)
  const mid=(await db.query("select id from meetings where club_id='intro-a'")).rows[0].id
  const foreign=(await db.query("select id from meetings where club_id='intro-b'")).rows[0].id
  const roles=['saa','po','tmod','ge','evaluator-1','speaker-1','ttm','timer','ah-counter','grammarian','listener','unrelated']
  const ids=new Map(roles.map((role,index)=>[role,`00000000-0000-4000-8000-${String(index+1).padStart(12,'0')}`]))
  for(const role of roles){
   await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[ids.get(role),role+'@example.invalid'])
   await db.query("insert into member_signups(name,email,status,club_id) values($1,$2,'approved','intro-a')",[role,role+'@example.invalid'])
   if(role!=='unrelated')await db.query("insert into meeting_role_assignments(meeting_id,club_id,role_id,status,taken_by_name,taken_by_email) values($1,'intro-a',$2,'taken',$2,$3)",[mid,role,role+'@example.invalid'])
  }
  await db.exec("insert into members(name,email,club_id) values('Speaker','speaker-1@example.invalid','intro-a')")
  await db.exec("insert into pathway_enrollments(club_id,member_id,path_name,updated_by) select 'intro-a',id,'Dynamic Leadership','vpe@example.invalid' from members where email='speaker-1@example.invalid'")
  const path=(await db.query('select id from pathway_enrollments')).rows[0].id
  async function identity(role,dbRole='authenticated',emailOverride=null){
   await db.exec('reset role');await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:ids.get(role),email:emailOverride??role+'@example.invalid',role:dbRole})]);await db.exec('set role '+dbRole)
  }
  for(const role of roles){
   if(role==='timer')continue
   await identity(role)
   await db.query('select save_my_introduction($1)',[role+' introduction'])
   assert.equal((await db.query('select get_my_introduction() intro')).rows[0].intro,role+' introduction')
  }
  await identity('speaker-1')
  await db.query("select save_meeting_speech_title($1,'speaker-1','A better tomorrow')",[mid])
  await db.query("select save_meeting_speech($1,'speaker-1',$2,2,4.1)",[mid,path])
  const expected={saa:['po'],po:['tmod'],tmod:['evaluator-1','ge','speaker-1','ttm'],ge:['ah-counter','grammarian','listener','timer'],'evaluator-1':['speaker-1'],'speaker-1':['speaker-1'],unrelated:[]}
  for(const [actor,targets] of Object.entries(expected)){
   await identity(actor)
   const rows=(await db.query('select * from get_meeting_role_briefing($1)',[mid])).rows
   assert.deepEqual(rows.map((row)=>row.role_id).sort(),targets.sort(),actor)
   for(const row of rows){
    if(actor==='evaluator-1'||actor==='speaker-1')assert.equal(row.introduction,null,'speaker profile intro not shared with evaluator')
    else assert.equal(row.introduction,row.role_id==='timer'?'':row.role_id+' introduction')
    if(row.role_id==='speaker-1'){
     assert.equal(row.speech_title,'A better tomorrow')
     assert.equal(row.path_name,actor==='tmod'?null:'Dynamic Leadership')
     assert.equal(row.project_number === null ? null : Number(row.project_number),actor==='tmod'?null:4.1)
    }
   }
   assert.equal((await db.query('select * from get_meeting_role_briefing($1)',[foreign])).rows.length,0)
  }
  await identity('unrelated')
  await assert.rejects(db.query("select save_meeting_speech_title($1,'speaker-1','Spoofed')",[mid]),/assigned speaker/)
  await assert.rejects(db.query('select * from member_introductions'),/permission denied/)
  await assert.rejects(db.query('select * from meeting_speech_titles'),/permission denied/)
  await assert.rejects(db.query('select save_my_introduction($1)',['x'.repeat(2001)]),/2000 characters/)
  await identity('unrelated','authenticated','tmod@example.invalid')
  assert.equal((await db.query('select * from get_meeting_role_briefing($1)',[mid])).rows.length,0,'JWT email spoof must not choose host role')
  await db.exec('reset role')
  await db.query("update meeting_role_assignments set taken_by_email='replacement@example.invalid' where meeting_id=$1 and role_id='speaker-1'",[mid])
  await identity('evaluator-1')
  const stale=(await db.query('select * from get_meeting_role_briefing($1)',[mid])).rows[0]
  assert.equal(stale.speech_title,null);assert.equal(stale.path_name,null)
  await db.exec('reset role');await db.query('update meetings set cancelled=true where id=$1',[mid])
  await identity('tmod');assert.equal((await db.query('select * from get_meeting_role_briefing($1)',[mid])).rows.length,0)
  await identity('speaker-1','anon')
  await assert.rejects(db.query('select get_my_introduction()'),/permission denied/)
  await assert.rejects(db.query('select * from get_meeting_role_briefing($1)',[mid]),/permission denied/)
 }finally{await db.close()}
})
