import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('the deployed scheduler uses the VPE speaker default with paired slots, legacy compatibility and unchanged permissions', async () => {
  const db=new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create function auth.jwt() returns jsonb language sql as 'select current_setting(''request.jwt.claims'',true)::jsonb';
      create function auth.uid() returns uuid language sql as 'select (auth.jwt()->>''sub'')::uuid';
      grant usage on schema auth to authenticated,anon;
      grant execute on all functions in schema auth to authenticated,anon;
      create table president_verifications(email text,status text);
      insert into president_verifications values('president@example.invalid','approved');
      create table clubs(id text primary key,name text,president_email text,president_name text,status text,meeting_day text,meeting_time text);
      create table excom_appointments(club_id text,role text,name text,email text,appointed_by_email text,appointed_at timestamptz default now());
      create table member_signups(club_id text,name text,email text,status text);
      create table members(club_id text,name text,email text,is_active boolean,membership_end date);
      create table meetings(id bigint generated always as identity primary key,club_id text,label text,meeting_date date,time text,cancelled boolean default false,finalized boolean default false);
      create table meeting_role_assignments(id bigint generated always as identity primary key,club_id text,meeting_id bigint,role_id text,status text default 'open',taken_by_name text,taken_by_email text,unique(meeting_id,role_id));
      create function current_club_id() returns text language sql stable security definer set search_path='' as $$
        select coalesce((select club_id from public.excom_appointments where email=auth.jwt()->>'email' limit 1),
          (select club_id from public.member_signups where email=auth.jwt()->>'email' and status='approved' limit 1));
      $$;
      grant select on clubs,excom_appointments,member_signups,members,meetings,meeting_role_assignments to authenticated;
      grant insert,update on meetings,meeting_role_assignments to authenticated;
      grant usage,select on all sequences in schema public to authenticated;
    `)
    for (const file of ['20261211161152_club_configurations_booking_window.sql',
      '20261211163227_club_schedule_timezone_auto_meetings.sql','20261212080356_club_default_speaker_count.sql','20261212085205_club_agenda_defaults.sql']) {
      await db.exec(await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'))
    }
    await db.exec(await readFile(new URL('../supabase/tests/club-agenda-defaults.sql',import.meta.url),'utf8'))
    await db.exec(await readFile(new URL('../supabase/tests/club-default-speakers.sql',import.meta.url),'utf8'))
    assert.equal((await db.query('select count(*)::int n from meetings')).rows[0].n,0,'fixtures must roll back')
    assert.equal((await db.query("select count(*)::int n from pg_proc where proname='save_club_configurations'")).rows[0].n,1,'RPC must not be ambiguous')
  } finally {await db.close()}
})
