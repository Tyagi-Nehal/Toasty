begin;
-- Only trusted Auth app_metadata can grant this role; user_metadata is ignored.
-- Read the current server record so revocation does not wait for JWT refresh.
create schema if not exists toasty_private;
revoke all on schema toasty_private from public,anon;
grant usage on schema toasty_private to authenticated;
create function toasty_private.is_club_test_admin(p_club_id text)
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists(
    select 1 from auth.users u join public.clubs c on c.id=p_club_id
    where u.id=auth.uid() and u.email_confirmed_at is not null and c.status='approved'
      and coalesce(u.raw_app_meta_data->'club_test_admin_clubs','[]'::jsonb) ? p_club_id
  );
$$;
revoke all on function toasty_private.is_club_test_admin(text) from public,anon;
grant execute on function toasty_private.is_club_test_admin(text) to authenticated;
create function public.get_my_test_admin_clubs()
returns table(club_id text,club_name text) language sql stable security definer set search_path='' as $$
  select c.id,c.name from public.clubs c
    where toasty_private.is_club_test_admin(c.id) order by c.id;
$$;
revoke all on function public.get_my_test_admin_clubs() from public,anon;
grant execute on function public.get_my_test_admin_clubs() to authenticated;

-- Add only the operational permissions already available through officer UIs.
-- Leave founder verification, club approval, points ledgers, votes, and award
-- history under their existing policies and audited RPCs.
do $$
declare table_name text;
begin
  foreach table_name in array array['excom_appointments','excom_applications','member_signups','members','member_renewals',
    'club_mentors','meetings','meeting_role_assignments','role_history','role_notifications','agendas','attendance','moms',
    'polls','club_content_blocks','club_page_photos','excom_profiles','meeting_photos','feedback','club_configurations'] loop
    execute format('create policy "club test admin operations" on public.%I for all to authenticated using (club_id=(select public.current_club_id()) and toasty_private.is_club_test_admin(club_id)) with check (club_id=(select public.current_club_id()) and toasty_private.is_club_test_admin(club_id))',table_name);
  end loop;
end;
$$;
create policy "club test admin deduction audit read" on public.excom_point_deductions
  for select to authenticated using(club_id=(select public.current_club_id()) and toasty_private.is_club_test_admin(club_id));
create policy "club test admin poll read" on public.poll_votes
  for select to authenticated using(club_id=(select public.current_club_id()) and toasty_private.is_club_test_admin(club_id));
create policy "club test admin photo management" on storage.objects for all to authenticated
  using(bucket_id='club-photos' and (storage.foldername(name))[1]=(select public.current_club_id())
    and toasty_private.is_club_test_admin((storage.foldername(name))[1]))
  with check(bucket_id='club-photos' and (storage.foldername(name))[1]=(select public.current_club_id())
    and toasty_private.is_club_test_admin((storage.foldername(name))[1]));

-- Extend explicit server-side role guards without replacing their validation,
-- tenancy, deadline, optimistic-lock, or audit logic. Fail if live guards drift.
do $patch$
declare
  target record;
  definition text;
  original text;
  updated text;
  needle text;
  replacement text;
begin
  for target in select * from (values
    ('public.can_manage_pathways(text)', 'lower(c.president_email) = lower(auth.jwt()->>''email'')', '(lower(c.president_email) = lower(auth.jwt()->>''email'') or toasty_private.is_club_test_admin(p_club_id))'),
    ('public.deduct_excom_points(bigint,integer,text,uuid)', 'lower(c.president_email) = actor', '(lower(c.president_email) = actor or toasty_private.is_club_test_admin(cid))'),
    ('public.ensure_upcoming_club_meetings()', 'lower(club.president_email) = actor', '(lower(club.president_email) = actor or toasty_private.is_club_test_admin(cid))'),
    ('public.add_meeting_speaker_pair(bigint)', 'lower(c.president_email)=actor', '(lower(c.president_email)=actor or toasty_private.is_club_test_admin(cid))'),
    ('public.remove_meeting_speaker_pair(bigint,integer,jsonb)', 'lower(c.president_email)=actor', '(lower(c.president_email)=actor or toasty_private.is_club_test_admin(cid))'),
    ('public.save_role_agenda_details(bigint,text,text,text)', 'if not found then raise exception ''This role is no longer', 'if not found and not toasty_private.is_club_test_admin(m.club_id) then raise exception ''This role is no longer'),
    ('public.save_saa_agenda_details(bigint,text,text,text)', 'if not found then raise exception ''Only the SAA assigned', 'if not found and not toasty_private.is_club_test_admin(m.club_id) then raise exception ''Only the SAA assigned'),
    ('public.guard_member_meeting_booking()', 'if auth.uid() is null then raise exception ''Please sign in before booking a role.''; end if;', 'if auth.uid() is null then raise exception ''Please sign in before booking a role.''; end if; if new.club_id=public.current_club_id() and toasty_private.is_club_test_admin(new.club_id) then return new; end if;')
  ) guards(signature,needle,replacement) loop
    select prosrc,pg_get_functiondef(oid) into strict original,definition from pg_proc where oid=target.signature::regprocedure;
    -- The inspected production scheduler uses compact equality formatting.
    if target.signature='public.ensure_upcoming_club_meetings()' and position(target.needle in original)=0 then
      target.needle:=replace(target.needle,' = ','=');
      target.replacement:=replace(target.replacement,' = ','=');
    end if;
    if position(target.needle in original)=0 or length(original)-length(replace(original,target.needle,''))<>length(target.needle) then
      raise exception 'Expected authorization guard missing or ambiguous in %; inspect live state.',target.signature;
    end if;
    updated:=replace(original,target.needle,target.replacement);
    execute replace(definition,original,updated);
  end loop;
  select prosrc,pg_get_functiondef(oid) into strict original,definition from pg_proc
    where oid='public.check_appointer_is_verified_president()'::regprocedure;
  if original !~ '^[[:space:]]*begin' or position('from president_verifications' in original)=0 then
    raise exception 'Expected appointer guard missing; inspect live state.';
  end if;
  updated:=regexp_replace(original,'^([[:space:]]*begin)', E'\\1\n  if lower(new.appointed_by_email)=lower(auth.jwt()->>''email'') and toasty_private.is_club_test_admin(new.club_id) then return new; end if;');
  updated:=replace(updated,'from president_verifications','from public.president_verifications');
  execute replace(definition,original,updated);
end;
$patch$;
alter function public.check_appointer_is_verified_president() set search_path='';
notify pgrst,'reload schema';
commit;
