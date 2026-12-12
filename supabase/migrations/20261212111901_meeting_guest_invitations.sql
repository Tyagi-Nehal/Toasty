begin;
create table public.meeting_guests(
  id bigint generated always as identity primary key,
  meeting_id bigint not null references public.meetings(id) on delete cascade,
  club_id text not null references public.clubs(id) on delete cascade,
  designation text not null check(designation in ('TM','DTM','Guest')),
  name text not null check(length(trim(name)) between 1 and 160),
  email text not null check(email=lower(trim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique(meeting_id,email)
);
create index meeting_guests_email_idx on public.meeting_guests(email,meeting_id) where revoked_at is null;
create index meeting_guests_club_idx on public.meeting_guests(club_id);
alter table public.meeting_guests enable row level security;
revoke all on public.meeting_guests from public,anon,authenticated;
grant select,insert,update on public.meeting_guests to authenticated;
grant usage,select on sequence public.meeting_guests_id_seq to authenticated;
grant all on public.meeting_guests to service_role;

-- This reads current trusted Auth identity, not user-editable metadata. It adds
-- no club membership and leaves current_club_id() completely unchanged.
create function toasty_private.is_invited_meeting(p_meeting_id bigint)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.meeting_guests g
   join auth.users u on u.id=auth.uid() and lower(u.email)=g.email and u.email_confirmed_at is not null
   join public.meetings m on m.id=g.meeting_id and m.club_id=g.club_id
   join public.clubs c on c.id=g.club_id and c.status='approved'
   where g.meeting_id=p_meeting_id and g.revoked_at is null);
$$;
revoke all on function toasty_private.is_invited_meeting(bigint) from public,anon;
grant execute on function toasty_private.is_invited_meeting(bigint) to authenticated;
create policy "guest list officer read" on public.meeting_guests for select to authenticated
 using(club_id=(select public.current_club_id()) and public.can_manage_pathways(club_id));
create policy "guest list officer insert" on public.meeting_guests for insert to authenticated
 with check(club_id=(select public.current_club_id()) and public.can_manage_pathways(club_id)
   and exists(select 1 from public.meetings m where m.id=meeting_id and m.club_id=meeting_guests.club_id));
create policy "guest list officer update" on public.meeting_guests for update to authenticated
 using(club_id=(select public.current_club_id()) and public.can_manage_pathways(club_id))
 with check(club_id=(select public.current_club_id()) and public.can_manage_pathways(club_id)
   and exists(select 1 from public.meetings m where m.id=meeting_id and m.club_id=meeting_guests.club_id));
create policy "guest own invitation read" on public.meeting_guests for select to authenticated
 using(email=lower((select auth.jwt())->>'email') and toasty_private.is_invited_meeting(meeting_id));
create policy "invited meeting read" on public.meetings for select to authenticated
 using(toasty_private.is_invited_meeting(id));
create policy "invited role board read" on public.meeting_role_assignments for select to authenticated
 using(toasty_private.is_invited_meeting(meeting_id));
create policy "invited agenda read" on public.agendas for select to authenticated
 using(toasty_private.is_invited_meeting(meeting_id));

create function public.get_my_meeting_invitations()
returns table(meeting_id bigint,club_id text,club_name text,meeting_label text,meeting_date date,meeting_time text,
 timezone text,cancelled boolean,guest_name text,designation text)
language sql stable security definer set search_path='' as $$
 select m.id,c.id,c.name,m.label,m.meeting_date,m.time,c.timezone,m.cancelled,g.name,g.designation
 from public.meeting_guests g join public.meetings m on m.id=g.meeting_id and m.club_id=g.club_id
 join public.clubs c on c.id=g.club_id and c.status='approved'
 join auth.users u on u.id=auth.uid() and lower(u.email)=g.email and u.email_confirmed_at is not null
 where g.revoked_at is null and auth.uid() is not null
 order by m.meeting_date,m.id;
$$;
revoke all on function public.get_my_meeting_invitations() from public,anon;
grant execute on function public.get_my_meeting_invitations() to authenticated;

-- Assigned guests may contribute exactly their SAA/TMOD/Grammarian fields,
-- subject to the same assignment, cancellation, date and validation guards.
-- They gain no role-booking or full-agenda write policy.
do $$
declare signature text; source text; definition text; updated text; needle text;
begin
 foreach signature in array array['public.save_saa_agenda_details(bigint,text,text,text)','public.save_role_agenda_details(bigint,text,text,text)'] loop
   select prosrc,pg_get_functiondef(oid) into strict source,definition from pg_proc where oid=signature::regprocedure;
   needle:=case when position('club_id=public.current_club_id()' in source)>0 then 'club_id=public.current_club_id()' else 'club_id = public.current_club_id()' end;
   if position(needle in source)=0 or length(source)-length(replace(source,needle,''))<>length(needle) then raise exception 'Inspect current role agenda meeting guard in %',signature; end if;
   updated:=replace(source,needle, '(club_id=public.current_club_id() or toasty_private.is_invited_meeting(id))');
   execute replace(definition,source,updated);
 end loop;
end;
$$;

-- An invited external speaker can declare their own path without being added
-- to the club's membership or exposing another club's pathway records.
alter table public.meeting_speeches alter column enrollment_id drop not null;
alter table public.meeting_speeches add column guest_path_name text
  check(guest_path_name is null or length(trim(guest_path_name)) between 1 and 160);
alter table public.meeting_speeches add constraint meeting_speech_path_source check(
  (enrollment_id is not null and guest_path_name is null) or (enrollment_id is null and guest_path_name is not null));
do $$
declare definition text:=pg_get_functiondef('public.save_meeting_speech(bigint,text,uuid,integer,integer)'::regprocedure);
begin
  if position('enrollment_id=excluded.enrollment_id,speaker_email' in definition)=0 then raise exception 'Inspect member speech save'; end if;
  execute replace(definition,'enrollment_id=excluded.enrollment_id,speaker_email','enrollment_id=excluded.enrollment_id,guest_path_name=null,speaker_email');
end;
$$;
create function public.save_guest_meeting_speech(p_meeting_id bigint,p_role_id text,p_path_name text,p_level integer,p_project_number integer)
returns void language plpgsql security definer set search_path='' as $$
declare assignment public.meeting_role_assignments%rowtype; actor text:=lower(auth.jwt()->>'email');
begin
  if not toasty_private.is_invited_meeting(p_meeting_id) then raise exception 'This meeting invitation is unavailable.'; end if;
  if p_role_id is null or p_role_id !~ '^speaker-[1-9][0-9]*$' or p_path_name is null or length(trim(p_path_name)) not between 1 and 160
    or p_level is null or p_level not between 1 and 5 or p_project_number is null or p_project_number<1 then raise exception 'Choose a pathway, Level 1–5, and a positive project number.'; end if;
  perform 1 from public.meetings where id=p_meeting_id and not cancelled for share;
  if not found then raise exception 'This meeting is unavailable.'; end if;
  select * into assignment from public.meeting_role_assignments where meeting_id=p_meeting_id and role_id=p_role_id for share;
  if not found or assignment.status not in ('taken','auto') or lower(assignment.taken_by_email) is distinct from actor then raise exception 'Only the assigned speaker can save these details.'; end if;
  insert into public.meeting_speeches(assignment_id,club_id,guest_path_name,speaker_email,level,project_number)
    values(assignment.id,assignment.club_id,trim(p_path_name),actor,p_level,p_project_number)
    on conflict(assignment_id) do update set enrollment_id=null,guest_path_name=excluded.guest_path_name,speaker_email=excluded.speaker_email,
      level=excluded.level,project_number=excluded.project_number,updated_at=clock_timestamp();
end;
$$;
create or replace function public.get_meeting_speeches(p_meeting_id bigint default null)
returns table(meeting_id bigint,meeting_label text,meeting_date date,role_id text,speaker_name text,speaker_email text,
 enrollment_id uuid,path_name text,level integer,project_number integer,updated_at timestamptz)
language sql stable security definer set search_path='' as $$
 select m.id,m.label,m.meeting_date,a.role_id,a.taken_by_name,s.speaker_email,p.id,coalesce(p.path_name,s.guest_path_name),s.level,s.project_number,s.updated_at
 from public.meeting_speeches s
 join public.meeting_role_assignments a on a.id=s.assignment_id and a.club_id=s.club_id
 join public.meetings m on m.id=a.meeting_id and m.club_id=s.club_id
 left join public.pathway_enrollments p on p.id=s.enrollment_id and p.club_id=s.club_id
 left join public.members member on member.id=p.member_id and member.club_id=p.club_id and lower(member.email)=s.speaker_email
 where auth.uid() is not null and (s.club_id=public.current_club_id() or toasty_private.is_invited_meeting(m.id)) and not m.cancelled
 and exists(select 1 from public.clubs where id=s.club_id and status='approved')
 and a.status in ('taken','auto') and lower(a.taken_by_email)=s.speaker_email
 and ((s.enrollment_id is not null and member.id is not null) or (s.enrollment_id is null and exists(
   select 1 from public.meeting_guests g where g.meeting_id=m.id and g.club_id=s.club_id and g.email=s.speaker_email and g.revoked_at is null)))
 and (p_meeting_id is null or m.id=p_meeting_id)
 and (s.speaker_email=lower(auth.jwt()->>'email') or public.can_manage_pathways(s.club_id)
   or exists(select 1 from public.meeting_role_assignments evaluator where evaluator.meeting_id=m.id and evaluator.club_id=s.club_id
     and evaluator.role_id=replace(a.role_id,'speaker-','evaluator-') and evaluator.status in ('taken','auto')
     and lower(evaluator.taken_by_email)=lower(auth.jwt()->>'email')))
 order by m.meeting_date,a.role_id;
$$;
revoke all on function public.save_guest_meeting_speech(bigint,text,text,integer,integer) from public,anon;
grant execute on function public.save_guest_meeting_speech(bigint,text,text,integer,integer) to authenticated;
notify pgrst,'reload schema';
commit;
