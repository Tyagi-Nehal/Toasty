begin;
set local lock_timeout = '5s';

alter table public.pathway_entries
  add column self_reported boolean not null default false,
  add column project_number numeric check (project_number between 1 and 2147483647);

create function toasty_private.can_log_own_pathway_speech(p_club_id text, p_member_id bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.can_view_pathways(p_club_id, p_member_id) and exists (
    select 1 from public.members member
    join auth.users actor on actor.id = (select auth.uid()) and actor.email_confirmed_at is not null
      and lower(actor.email) = lower(member.email)
    where member.id = p_member_id and member.club_id = p_club_id and not member.is_test_account
  );
$$;
revoke all on function toasty_private.can_log_own_pathway_speech(text,bigint) from public, anon;
grant execute on function toasty_private.can_log_own_pathway_speech(text,bigint) to authenticated;

create policy "Members can add their own pathway speeches"
on public.pathway_entries for insert to authenticated
with check (self_reported and kind = 'speech' and toasty_private.can_log_own_pathway_speech(club_id, member_id));

create policy "Members can edit their own submitted pathway speeches"
on public.pathway_entries for update to authenticated
using (self_reported and kind = 'speech' and toasty_private.can_log_own_pathway_speech(club_id, member_id))
with check (self_reported and kind = 'speech' and toasty_private.can_log_own_pathway_speech(club_id, member_id));

create or replace function public.validate_pathway_record()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  parent public.pathway_enrollments%rowtype;
  manager boolean := coalesce(public.can_manage_pathways(new.club_id), false);
  own_speech boolean := false;
begin
  if tg_table_name = 'pathway_entries' then
    if tg_op = 'UPDATE' then
      new.self_reported := old.self_reported;
    elsif not manager then
      new.self_reported := true;
    end if;
    own_speech := new.self_reported and new.kind = 'speech'
      and toasty_private.can_log_own_pathway_speech(new.club_id, new.member_id);
    if new.self_reported and new.kind <> 'speech' then
      raise exception 'Member-submitted progress records must be speeches.' using errcode = '23514';
    end if;
    if tg_op = 'INSERT' and new.self_reported and not own_speech then
      raise exception 'You can log speeches only on your own pathway.' using errcode = '42501';
    end if;
  end if;
  if not manager and not own_speech then
    raise exception 'Only your club VPE or President can manage this Pathways record.' using errcode = '42501';
  end if;
  if not exists(select 1 from public.members m where m.id = new.member_id and m.club_id = new.club_id and not m.is_test_account)
    then raise exception 'Choose a real member of this club.'; end if;
  if tg_op = 'UPDATE' then
    if new.id <> old.id or new.club_id <> old.club_id or new.member_id <> old.member_id then
      raise exception 'A Pathways record cannot be transferred to another member or club.';
    end if;
    new.created_at := old.created_at;
  end if;
  if new.completed_on > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'A completion date cannot be in the future.';
  end if;
  if tg_table_name = 'pathway_entries' then
    if tg_op = 'UPDATE' and new.enrollment_id <> old.enrollment_id then
      raise exception 'A progress record cannot be moved to another path.';
    end if;
    select * into parent from public.pathway_enrollments p where p.id = new.enrollment_id for share;
    if not found or parent.club_id <> new.club_id or parent.member_id <> new.member_id then
      raise exception 'The path and member do not match.';
    end if;
    if own_speech and new.level > parent.current_level then
      raise exception 'Choose Level % or earlier for this pathway.', parent.current_level using errcode = '22023';
    end if;
    if new.meeting_id is not null and not exists(
      select 1 from public.meetings m where m.id = new.meeting_id and m.club_id = new.club_id
    ) then raise exception 'Choose a meeting from this club.'; end if;
  end if;
  new.updated_by := lower(auth.jwt()->>'email');
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create or replace function public.save_meeting_speech(
  p_meeting_id bigint, p_role_id text, p_enrollment_id uuid, p_level integer, p_project_number numeric
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  cid text := public.current_club_id();
  actor text := lower(auth.jwt()->>'email');
  meeting public.meetings%rowtype;
  assignment public.meeting_role_assignments%rowtype;
  current_level integer;
begin
  if auth.uid() is null or cid is null or actor is null then raise exception 'Sign in with your club account.'; end if;
  if p_role_id is null or p_role_id !~ '^speaker-[1-9][0-9]*$' or p_level is null or p_level not between 1 and 5
    or p_project_number is null or p_project_number < 1 or p_project_number > 2147483647
    then raise exception 'Choose a pathway, Level 1–5, and a positive project number.'; end if;
  select * into meeting from public.meetings where id = p_meeting_id and club_id = cid for share;
  if not found or meeting.cancelled or not exists(select 1 from public.clubs where id = cid and status = 'approved')
    then raise exception 'This meeting is unavailable.'; end if;
  select * into assignment from public.meeting_role_assignments
    where meeting_id = p_meeting_id and club_id = cid and role_id = p_role_id for share;
  if not found or assignment.status not in ('taken','auto') or lower(assignment.taken_by_email) is distinct from actor
    then raise exception 'Only the assigned speaker can save these details.'; end if;
  select p.current_level into current_level
    from public.pathway_enrollments p join public.members m on m.id = p.member_id and m.club_id = p.club_id
    where p.id = p_enrollment_id and p.club_id = cid and lower(m.email) = actor for share of p, m;
  if not found then raise exception 'Choose one of your enrolled pathways.'; end if;
  if p_level > current_level
    then raise exception 'Choose Level % or earlier for this pathway.', current_level using errcode = '22023'; end if;
  insert into public.meeting_speeches(assignment_id,club_id,enrollment_id,speaker_email,level,project_number)
    values(assignment.id,cid,p_enrollment_id,actor,p_level,p_project_number)
    on conflict(assignment_id) do update set enrollment_id=excluded.enrollment_id,guest_path_name=null,
      speaker_email=excluded.speaker_email,level=excluded.level,project_number=excluded.project_number,
      updated_at=clock_timestamp();
end;
$$;

-- The enrollment and current assignment are the source of truth. This also
-- surfaces existing Roles records with no copied progress rows or backfill.
create function public.get_pathway_meeting_speeches(p_enrollment_id uuid)
returns table (meeting_id bigint, meeting_label text, meeting_date date, role_id text,
  level integer, project_number numeric, speech_title text, evaluation_path text)
language sql stable security definer set search_path = '' as $$
  select speech.meeting_id, speech.meeting_label, speech.meeting_date, speech.role_id,
    speech.level, speech.project_number, title.title, evaluation.name
  from public.pathway_enrollments path
  join public.get_meeting_speeches() speech on speech.enrollment_id = path.id
  join public.meeting_role_assignments assignment on assignment.meeting_id = speech.meeting_id
    and assignment.club_id = path.club_id and assignment.role_id = speech.role_id
  left join public.meeting_speech_titles title on title.assignment_id = assignment.id
    and title.speaker_email = speech.speaker_email
  left join storage.objects evaluation on evaluation.bucket_id = 'evaluation-forms'
    and evaluation.name = case when speech.speaker_email = (select lower(auth.jwt()->>'email'))
      then toasty_private.completed_evaluation_path(speech.meeting_id, speech.role_id, false) end
  where path.id = p_enrollment_id and public.can_view_pathways(path.club_id, path.member_id)
  order by speech.meeting_date desc, speech.role_id;
$$;
revoke all on function public.get_pathway_meeting_speeches(uuid) from public, anon;
grant execute on function public.get_pathway_meeting_speeches(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
