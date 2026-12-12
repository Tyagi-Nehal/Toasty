begin;
create table public.club_configurations (
  club_id text primary key references public.clubs(id) on delete cascade,
  booking_meeting_count integer not null default 1 check (booking_meeting_count >= 1),
  updated_at timestamptz not null default now()
);
alter table public.club_configurations enable row level security;
revoke all on public.club_configurations from public, anon, authenticated;
grant select, insert, update on public.club_configurations to authenticated;
grant all on public.club_configurations to service_role;

create policy "club configurations member read" on public.club_configurations
  for select to authenticated using (club_id = (select public.current_club_id()));
create policy "club configurations vpe insert" on public.club_configurations
  for insert to authenticated with check (
    club_id = (select public.current_club_id()) and (
      exists (select 1 from public.excom_appointments a where a.club_id = club_configurations.club_id
        and lower(a.email) = lower((select auth.jwt()) ->> 'email') and a.role in ('VPE', 'Ass. VPE'))
      or exists (select 1 from public.clubs c where c.id = club_configurations.club_id
        and lower(c.president_email) = lower((select auth.jwt()) ->> 'email') and c.status = 'approved')
    )
  );
create policy "club configurations vpe update" on public.club_configurations
  for update to authenticated using (
    club_id = (select public.current_club_id()) and (
      exists (select 1 from public.excom_appointments a where a.club_id = club_configurations.club_id
        and lower(a.email) = lower((select auth.jwt()) ->> 'email') and a.role in ('VPE', 'Ass. VPE'))
      or exists (select 1 from public.clubs c where c.id = club_configurations.club_id
        and lower(c.president_email) = lower((select auth.jwt()) ->> 'email') and c.status = 'approved')
    )
  ) with check (
    club_id = (select public.current_club_id()) and (
      exists (select 1 from public.excom_appointments a where a.club_id = club_configurations.club_id
        and lower(a.email) = lower((select auth.jwt()) ->> 'email') and a.role in ('VPE', 'Ass. VPE'))
      or exists (select 1 from public.clubs c where c.id = club_configurations.club_id
        and lower(c.president_email) = lower((select auth.jwt()) ->> 'email') and c.status = 'approved')
    )
  );
insert into public.club_configurations(club_id) select id from public.clubs;
create index if not exists meetings_booking_window_idx
  on public.meetings(club_id, meeting_date, id) where not cancelled;

-- Validation needs a complete view of the assignments for a single club.
-- This is a trigger only, not an executable public RPC. Existing write RLS
-- stays in force, while member bookings get additional invariant checks.
create function public.guard_member_meeting_booking()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  actor text := lower(auth.jwt() ->> 'email');
  m public.meetings%rowtype;
  meeting_count integer;
begin
  -- Dashboard/database owner operations and the scheduled Edge Function keep
  -- their trusted assignment path; a normal authenticated JWT cannot use it.
  if current_setting('role', true) in ('postgres', 'service_role', 'none') then return new; end if;
  if auth.uid() is null then raise exception 'Please sign in before booking a role.'; end if;

  if new.club_id = public.current_club_id() and (
    exists (select 1 from public.excom_appointments a where a.club_id = new.club_id
      and lower(a.email) = actor and a.role in ('VPE', 'Ass. VPE'))
    or exists (select 1 from public.clubs c where c.id = new.club_id
      and lower(c.president_email) = actor and c.status = 'approved')
  ) then return new; end if;

  if new.meeting_id is distinct from old.meeting_id or new.club_id is distinct from old.club_id
    or new.role_id is distinct from old.role_id then
    raise exception 'Members cannot move role assignments between meetings.';
  end if;
  -- Accepting/declining an existing assignment remains possible after the
  -- VPE shrinks the window. Only a new claim consumes booking availability.
  if new.status not in ('taken', 'auto') or (old.status = new.status and old.status in ('taken', 'auto')
    and lower(old.taken_by_email) = actor and lower(new.taken_by_email) = actor) then return new; end if;
  if new.status <> 'taken' or old.status <> 'open' or new.role_id in ('po', 'saa')
    or lower(new.taken_by_email) is distinct from actor or actor is null then
    raise exception 'This role is not available for self-selection.';
  end if;
  select * into m from public.meetings where id = new.meeting_id
    and club_id = public.current_club_id() and club_id = new.club_id for share;
  if not found or m.cancelled or m.finalized or m.meeting_date is null
    or m.meeting_date < (now() at time zone 'UTC')::date then
    raise exception 'This meeting is not open for role bookings.';
  end if;
  select booking_meeting_count into meeting_count from public.club_configurations
    where club_id = m.club_id for share;
  meeting_count := coalesce(meeting_count, 1);
  if not exists (
    select 1 from (
      select id from public.meetings where club_id = m.club_id and not cancelled
        and meeting_date >= (now() at time zone 'UTC')::date
        order by meeting_date, id limit meeting_count
    ) available where available.id = m.id
  ) then raise exception 'This meeting is outside the club booking window.'; end if;
  if not exists (select 1 from public.members member where member.club_id = m.club_id
    and lower(member.email) = actor and member.is_active
    and (member.membership_end is null or member.membership_end >= (now() at time zone 'UTC')::date)) then
    raise exception 'Your membership is inactive. Contact the Treasurer to renew.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(m.id::text || ':' || actor, 0));
  if exists (select 1 from public.meeting_role_assignments assignment
    where assignment.meeting_id = m.id and assignment.club_id = m.club_id and assignment.id <> old.id
      and assignment.status in ('taken', 'auto') and lower(assignment.taken_by_email) = actor) then
    raise exception 'You already have a role for this meeting.';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_member_meeting_booking() from public, anon, authenticated, service_role;
create trigger guard_member_meeting_booking before update on public.meeting_role_assignments
  for each row execute function public.guard_member_meeting_booking();
notify pgrst, 'reload schema';
commit;
