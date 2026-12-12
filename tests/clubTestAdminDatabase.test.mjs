import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const migration = (file) => readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8')

test('club test admin access uses trusted server metadata, preserves isolation and founder approval, and revokes immediately', async () => {
  const db=new PGlite()
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create schema storage;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_app_meta_data jsonb default '{}',raw_user_meta_data jsonb default '{}');
      create function auth.jwt() returns jsonb language sql as 'select current_setting(''request.jwt.claims'',true)::jsonb';
      create function auth.uid() returns uuid language sql as 'select (auth.jwt()->>''sub'')::uuid';
      grant usage on schema auth,storage to authenticated,anon;
      grant execute on all functions in schema auth to authenticated,anon;
      create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);
      create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
      alter table storage.objects enable row level security;
      grant select,insert,update,delete on storage.objects to authenticated;
    `)
    const snapshot=JSON.parse(await readFile(new URL('../supabase/architecture.snapshot.json',import.meta.url),'utf8'))
    // Restore table shapes and actual policy/function definitions into an isolated
    // test database, never by replaying the historical schema against production.
    for(const entry of snapshot.components.filter((item)=>item.kind==='columns')) {
      const columns=entry.definition.map((column)=>`"${column.name}" ${column.type}${column.identity==='YES'?' generated always as identity':column.default?' default '+column.default:''}${column.name==='id'?' primary key':''}`)
      await db.exec(`create table public.${entry.name}(${columns.join(',')}); alter table public.${entry.name} enable row level security`)
    }
    await db.exec(`alter table agendas add unique(meeting_id); alter table meeting_role_assignments add unique(meeting_id,role_id);
      grant select,insert,update,delete on all tables in schema public to authenticated;
      grant usage,select on all sequences in schema public to authenticated;
      set check_function_bodies=off;`)
    for(const entry of snapshot.components.filter((item)=>item.kind==='function')) await db.exec(entry.definition)
    await db.exec('set check_function_bodies=on')
    for(const entry of snapshot.components.filter((item)=>item.kind==='policy')) {
      const [schema,table,...name]=entry.name.split('.')
      const d=entry.definition
      await db.exec(`create policy "${name.join('.')}" on ${schema}.${table} for ${d.command} to ${d.roles.join(',')}${d.using?' using ('+d.using+')':''}${d.check?' with check ('+d.check+')':''}`)
    }
    await db.exec(`create trigger check_appointer before insert on excom_appointments for each row execute function check_appointer_is_verified_president()`)
    for(const file of ['20261211161152_club_configurations_booking_window.sql','20261211163227_club_schedule_timezone_auto_meetings.sql',
      '20261211154305_agenda_meeting_mode.sql','20261212080356_club_default_speaker_count.sql','20261212081628_meeting_speaker_pairs.sql',
      '20261212083454_club_test_admin_access.sql']) {
      if (file==='20261212083454_club_test_admin_access.sql') {
        // Production's inspected scheduler uses compact equality formatting.
        await db.exec(`do $$ declare definition text:=pg_get_functiondef('public.ensure_upcoming_club_meetings()'::regprocedure); begin
          execute replace(definition,'lower(club.president_email) = actor','lower(club.president_email)=actor');
        end $$;`)
      }
      await db.exec(await migration(file))
    }
    await db.exec(`
      insert into clubs(id,name,status,president_email,meeting_day,meeting_time) values
        ('admin-a','Admin A','approved','president@example.invalid','Thursday','5:00 PM'),
        ('admin-b','Admin B','approved','other-president@example.invalid','Friday','6:00 PM'),
        ('admin-pending','Pending','pending','pending-president@example.invalid','Friday','6:00 PM');
      insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values
        ('00000000-0000-0000-0000-000000000001','admin@example.invalid',now(),'{"club_test_admin_clubs":["admin-a","admin-pending"]}'),
        ('00000000-0000-0000-0000-000000000002','member@example.invalid',now(),'{}'),
        ('00000000-0000-0000-0000-000000000003','unconfirmed@example.invalid',null,'{"club_test_admin_clubs":["admin-a"]}');
      insert into member_signups(name,email,status,club_id) values('Admin','admin@example.invalid','approved','admin-a'),('Member','member@example.invalid','approved','admin-a');
      insert into meetings(label,meeting_date,club_id) values('Admin meeting',current_date+30,'admin-a'),('Other meeting',current_date+30,'admin-b');
      insert into feedback(subject,message,author_email,club_id) values('Admin fixture','Message','member@example.invalid','admin-a'),('Other fixture','Message','other@example.invalid','admin-b');
    `)
    async function identity(id,email,extras={},role='authenticated') {
      await db.exec('reset role')
      await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:id,email,role,...extras})])
      await db.exec('set role '+role)
    }
    const adminId='00000000-0000-0000-0000-000000000001'
    const memberId='00000000-0000-0000-0000-000000000002'
    await identity(adminId,'admin@example.invalid')
    assert.deepEqual((await db.query('select * from get_my_test_admin_clubs()')).rows.map((row)=>row.club_id),['admin-a'])
    assert.equal((await db.query("select toasty_private.is_club_test_admin('admin-b') allowed")).rows[0].allowed,false)
    assert.equal((await db.query("update feedback set read=true where club_id='admin-a' returning id")).rows.length,1)
    assert.equal((await db.query("update feedback set read=true where club_id='admin-b' returning id")).rows.length,0)
    assert.equal((await db.query("update clubs set status='pending' where id='admin-a' returning id")).rows.length,0,'admin must not gain founder club-approval access')
    await assert.rejects(db.query('select * from auth.users'),/permission denied/)
    await db.exec("insert into excom_appointments(role,name,email,appointed_by_email,club_id) values('Secretary','Secretary','secretary@example.invalid','admin@example.invalid','admin-a')")
    assert.equal((await db.query("select can_manage_pathways('admin-a') allowed")).rows[0].allowed,true)
    assert.equal((await db.query("select can_manage_pathways('admin-b') allowed")).rows[0].allowed,false)
    const mid=(await db.query("select id from meetings where club_id='admin-a' limit 1")).rows[0].id
    assert.equal((await db.query('select add_meeting_speaker_pair($1) slot',[mid])).rows[0].slot,1)
    await db.query('select save_role_agenda_details($1,$2,$3,$4)',[mid,'tmod','Admin theme',''])
    await db.query('select save_saa_agenda_details($1,$2,$3,$4)',[mid,'Online','https://example.invalid/meeting',''])
    const agenda=(await db.query('select theme,meeting_mode from agendas')).rows[0]
    assert.deepEqual(agenda,{theme:'Admin theme',meeting_mode:'Online'})
    const appointment=(await db.query("select id from excom_appointments where club_id='admin-a' limit 1")).rows[0].id
    await db.query('select deduct_excom_points($1,$2,$3,$4)',[appointment,1,'Admin test','10000000-0000-0000-0000-000000000001'])
    assert.equal((await db.query('select count(*)::int n from excom_point_deductions')).rows[0].n,1)
    await db.exec("insert into storage.objects(bucket_id,name) values('club-photos','admin-a/test.png')")
    await assert.rejects(db.exec("insert into storage.objects(bucket_id,name) values('club-photos','admin-b/test.png')"),/row-level security/)
    await identity(memberId,'member@example.invalid',{app_metadata:{club_test_admin_clubs:['admin-a']},user_metadata:{admin:true}})
    assert.equal((await db.query('select * from get_my_test_admin_clubs()')).rows.length,0,'forged JWT/user metadata must not grant access')
    assert.equal((await db.query("update feedback set read=false where club_id='admin-a' returning id")).rows.length,0)
    await assert.rejects(db.query('select add_meeting_speaker_pair($1)',[mid]),/Only your club VPE/)
    await assert.rejects(db.query('select save_role_agenda_details($1,$2,$3,$4)',[mid,'tmod','Unauthorized','']),/no longer assigned/)
    await identity('00000000-0000-0000-0000-000000000003','unconfirmed@example.invalid')
    assert.equal((await db.query("select toasty_private.is_club_test_admin('admin-a') allowed")).rows[0].allowed,false)
    await identity(adminId,'admin@example.invalid')
    await db.exec('reset role')
    await db.query("update auth.users set raw_app_meta_data='{}' where id=$1",[adminId])
    await db.exec('set role authenticated')
    assert.equal((await db.query('select * from get_my_test_admin_clubs()')).rows.length,0,'revocation must not require a fresh JWT')
    await db.exec('reset role')
    await db.exec(`insert into clubs(id,name,status,president_email) values('mahe-bengaluru-toastmasters-club','MAHE Bengaluru','approved','president@example.invalid');
      insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values('00000000-0000-0000-0000-000000000004','faizaannasir06@gmail.com',now(),'{"provider":"google"}');
      insert into member_signups(name,email,status,club_id) values('Faizaan','faizaannasir06@gmail.com','approved','mahe-bengaluru-toastmasters-club');`)
    const grant=await readFile(new URL('../supabase/operations/grant-club-test-admin.sql',import.meta.url),'utf8')
    await db.exec(grant);await db.exec(grant)
    const granted=(await db.query("select raw_app_meta_data from auth.users where email='faizaannasir06@gmail.com'")).rows[0].raw_app_meta_data
    assert.deepEqual(granted,{provider:'google',club_test_admin_clubs:['mahe-bengaluru-toastmasters-club']})
    await identity(memberId,'member@example.invalid',{},'anon')
    await assert.rejects(db.query('select * from get_my_test_admin_clubs()'),/permission denied/)
  } finally {await db.close()}
})
