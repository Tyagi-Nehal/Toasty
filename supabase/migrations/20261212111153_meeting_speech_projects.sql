begin;
-- Only the two guarded RPCs expose this store. There is no direct client grant.
create table public.meeting_speeches(
  assignment_id bigint primary key references public.meeting_role_assignments(id) on delete cascade,
  club_id text not null references public.clubs(id) on delete cascade,
  enrollment_id uuid not null references public.pathway_enrollments(id) on delete cascade,
  speaker_email text not null,
  level integer not null check(level between 1 and 5),
  project_number integer not null check(project_number>=1),
  updated_at timestamptz not null default clock_timestamp()
);
alter table public.meeting_speeches enable row level security;
revoke all on public.meeting_speeches from public,anon,authenticated;
grant all on public.meeting_speeches to service_role;
create index meeting_speeches_enrollment_idx on public.meeting_speeches(enrollment_id);
create index meeting_speeches_club_idx on public.meeting_speeches(club_id);

-- A member can save only for their current speaker assignment and own enrolled
-- path. Locks serialize this check with cancellation, reassignment and path edits.
create function public.save_meeting_speech(p_meeting_id bigint,p_role_id text,p_enrollment_id uuid,p_level integer,p_project_number integer)
returns void language plpgsql security definer set search_path='' as $$
declare cid text:=public.current_club_id(); actor text:=lower(auth.jwt()->>'email');
  meeting public.meetings%rowtype; assignment public.meeting_role_assignments%rowtype;
begin
  if auth.uid() is null or cid is null or actor is null then raise exception 'Sign in with your club account.'; end if;
  if p_role_id is null or p_role_id !~ '^speaker-[1-9][0-9]*$' or p_level is null or p_level not between 1 and 5
    or p_project_number is null or p_project_number<1 then raise exception 'Choose a pathway, Level 1–5, and a positive project number.'; end if;
  select * into meeting from public.meetings where id=p_meeting_id and club_id=cid for share;
  if not found or meeting.cancelled or not exists(select 1 from public.clubs where id=cid and status='approved') then raise exception 'This meeting is unavailable.'; end if;
  select * into assignment from public.meeting_role_assignments where meeting_id=p_meeting_id and club_id=cid and role_id=p_role_id for share;
  if not found or assignment.status not in ('taken','auto') or lower(assignment.taken_by_email) is distinct from actor then raise exception 'Only the assigned speaker can save these details.'; end if;
  perform 1 from public.pathway_enrollments p join public.members m on m.id=p.member_id and m.club_id=p.club_id
    where p.id=p_enrollment_id and p.club_id=cid and lower(m.email)=actor for share of p,m;
  if not found then raise exception 'Choose one of your enrolled pathways.'; end if;
  insert into public.meeting_speeches(assignment_id,club_id,enrollment_id,speaker_email,level,project_number)
    values(assignment.id,cid,p_enrollment_id,actor,p_level,p_project_number)
    on conflict(assignment_id) do update set enrollment_id=excluded.enrollment_id,speaker_email=excluded.speaker_email,
      level=excluded.level,project_number=excluded.project_number,updated_at=clock_timestamp();
end;
$$;
-- Evaluators see just their paired speaker's selected project, never private
-- pathway notes/history. VPE/President see all current speech declarations.
create function public.get_meeting_speeches(p_meeting_id bigint default null)
returns table(meeting_id bigint,meeting_label text,meeting_date date,role_id text,speaker_name text,speaker_email text,
 enrollment_id uuid,path_name text,level integer,project_number integer,updated_at timestamptz)
language sql stable security definer set search_path='' as $$
 select m.id,m.label,m.meeting_date,a.role_id,a.taken_by_name,s.speaker_email,p.id,p.path_name,s.level,s.project_number,s.updated_at
 from public.meeting_speeches s
 join public.meeting_role_assignments a on a.id=s.assignment_id and a.club_id=s.club_id
 join public.meetings m on m.id=a.meeting_id and m.club_id=s.club_id
 join public.pathway_enrollments p on p.id=s.enrollment_id and p.club_id=s.club_id
 join public.members member on member.id=p.member_id and member.club_id=p.club_id and lower(member.email)=s.speaker_email
 where auth.uid() is not null and s.club_id=public.current_club_id() and not m.cancelled
 and exists(select 1 from public.clubs where id=s.club_id and status='approved')
 and a.status in ('taken','auto') and lower(a.taken_by_email)=s.speaker_email
 and (p_meeting_id is null or m.id=p_meeting_id)
 and (s.speaker_email=lower(auth.jwt()->>'email') or public.can_manage_pathways(s.club_id)
   or exists(select 1 from public.meeting_role_assignments evaluator where evaluator.meeting_id=m.id and evaluator.club_id=s.club_id
     and evaluator.role_id=replace(a.role_id,'speaker-','evaluator-') and evaluator.status in ('taken','auto')
     and lower(evaluator.taken_by_email)=lower(auth.jwt()->>'email')))
 order by m.meeting_date,a.role_id;
$$;
revoke all on function public.save_meeting_speech(bigint,text,uuid,integer,integer) from public,anon;
revoke all on function public.get_meeting_speeches(bigint) from public,anon;
grant execute on function public.save_meeting_speech(bigint,text,uuid,integer,integer) to authenticated;
grant execute on function public.get_meeting_speeches(bigint) to authenticated;
notify pgrst,'reload schema';
commit;
