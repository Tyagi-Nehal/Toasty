import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('speaker pair RPCs allocate numbers, preserve reviewed assignments, enforce officer permissions, and roll back together', async () => {
  const db=new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.jwt() returns jsonb language sql as 'select current_setting(''request.jwt.claims'',true)::jsonb';
      create function auth.uid() returns uuid language sql as 'select (auth.jwt()->>''sub'')::uuid';
      grant usage on schema auth to authenticated,anon;
      grant execute on all functions in schema auth to authenticated,anon;
      create table president_verifications(email text,status text);
      insert into president_verifications values('president@example.invalid','approved');
      create table clubs(id text primary key,name text,president_email text,status text);
      create table excom_appointments(club_id text,role text,name text,email text,appointed_by_email text);
      create table member_signups(club_id text,name text,email text,status text);
      create table meetings(id bigint generated always as identity primary key,club_id text,label text,meeting_date date,cancelled boolean default false,finalized boolean default false);
      create table meeting_role_assignments(id bigint generated always as identity primary key,club_id text,meeting_id bigint,role_id text,status text default 'open',taken_by_name text,taken_by_email text,unique(meeting_id,role_id));
      create function current_club_id() returns text language sql stable security definer set search_path='' as $$
        select coalesce((select club_id from public.excom_appointments where email=auth.jwt()->>'email' limit 1),
          (select club_id from public.member_signups where email=auth.jwt()->>'email' and status='approved' limit 1));
      $$;
      grant select on clubs,excom_appointments,member_signups to authenticated;
      grant select,insert,update,delete on meetings,meeting_role_assignments to authenticated;
      grant usage,select on all sequences in schema public to authenticated;
      alter table meetings enable row level security;
      alter table meeting_role_assignments enable row level security;
    `)
    // Use the catalogued production RLS, also checked live before this change.
    const snapshot=JSON.parse(await readFile(new URL('../supabase/architecture.snapshot.json',import.meta.url),'utf8'))
    for(const policy of snapshot.components.filter((entry)=>entry.kind==='policy' && /^public\.(meetings|meeting_role_assignments)\./.test(entry.name))){
      const [,table,...name]=policy.name.split('.')
      const d=policy.definition
      await db.exec(`create policy "${name.join('.')}" on public.${table} for ${d.command} to ${d.roles.join(',')}${d.using?' using ('+d.using+')':''}${d.check?' with check ('+d.check+')':''}`)
    }
    await db.exec(await readFile(new URL('../supabase/migrations/20261212081628_meeting_speaker_pairs.sql',import.meta.url),'utf8'))
    await db.exec(await readFile(new URL('../supabase/tests/meeting-speaker-pairs.sql',import.meta.url),'utf8'))
    assert.equal((await db.query('select count(*)::int n from meetings')).rows[0].n,0)
    // Force the second insert to fail: the first speaker must not survive alone.
    await db.exec(`
      insert into clubs values('atomic','Atomic fixture','president@example.invalid','approved');
      insert into excom_appointments values('atomic','VPE','VPE','atomic@example.invalid','president@example.invalid');
      insert into meetings(club_id,label) values('atomic','Atomic fixture');
      create policy reject_evaluators on meeting_role_assignments as restrictive for insert to authenticated with check(role_id not like 'evaluator-%');
      select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","email":"atomic@example.invalid"}',false);
      set role authenticated;
    `)
    const mid=(await db.query("select id from meetings where club_id='atomic'")).rows[0].id
    await assert.rejects(db.query('select add_meeting_speaker_pair($1)',[mid]),/row-level security/)
    assert.equal((await db.query('select count(*)::int n from meeting_role_assignments')).rows[0].n,0)
  } finally {await db.close()}
})
