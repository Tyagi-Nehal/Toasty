import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
const migration=(file)=>readFile(new URL('../../supabase/migrations/'+file,import.meta.url),'utf8')
export async function productionDatabase(){
 const db=new PGlite()
 try{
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
    const snapshot=JSON.parse(await readFile(new URL('../../supabase/architecture.snapshot.json',import.meta.url),'utf8'))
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
      '20261212083454_club_test_admin_access.sql','20261212085205_club_agenda_defaults.sql','20261212110839_member_saa_numbering_and_speaker_defaults.sql','20261212111153_meeting_speech_projects.sql','20261212111901_meeting_guest_invitations.sql','20261212120034_invited_meeting_member_views.sql','20261212120527_agenda_guest_designations.sql','20261212122348_meeting_introductions_and_speech_titles.sql','20261213112901_decimal_speech_project_numbers.sql','20261213114424_agenda_role_detail_overrides.sql','20261213115039_sent_agenda_notifications.sql','20261213115607_invited_guest_agenda_notifications.sql']) {
      if (file==='20261212083454_club_test_admin_access.sql') {
        // Production's inspected scheduler uses compact equality formatting.
        await db.exec(`do $$ declare definition text:=pg_get_functiondef('public.ensure_upcoming_club_meetings()'::regprocedure); begin
          execute replace(definition,'lower(club.president_email) = actor','lower(club.president_email)=actor');
        end $$;`)
      }
      await db.exec(await migration(file))
    }

 return db
 }catch(error){await db.close();throw error}
}
