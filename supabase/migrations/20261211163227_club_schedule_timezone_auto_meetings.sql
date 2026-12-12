begin;
-- Both existing clubs are in India; new registrations explicitly supply a zone.
alter table public.clubs add column timezone text not null default 'Asia/Kolkata';
create function public.validate_club_timezone() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'Choose a valid IANA timezone for the club.';
  end if;
  return new;
end;
$$;
revoke all on function public.validate_club_timezone() from public, anon, authenticated, service_role;
create trigger validate_club_timezone before insert or update of timezone on public.clubs
  for each row execute function public.validate_club_timezone();

alter table public.club_configurations
  drop constraint club_configurations_booking_meeting_count_check,
  add check (booking_meeting_count between 1 and 52),
  add column regular_meeting_day text check (regular_meeting_day in ('Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday')),
  add column regular_meeting_time time;
update public.club_configurations config set
  regular_meeting_day = case when c.meeting_day in ('Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday') then c.meeting_day end,
  regular_meeting_time = case when c.meeting_time ~* '^(0?[1-9]|1[0-2]):[0-5][0-9] *(AM|PM)$|^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' then c.meeting_time::time end
  from public.clubs c where c.id = config.club_id;

alter table public.meetings add column regular_schedule_date date,
  add column automatically_scheduled boolean not null default false;
update public.meetings set regular_schedule_date = meeting_date;
create index meetings_regular_schedule_date_idx on public.meetings(club_id, regular_schedule_date);

-- Only schedule fields are synchronized; founder approval and all other club
-- fields stay untouched. Write authorization comes from configurations RLS.
create function public.sync_regular_club_schedule() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.clubs set meeting_day = coalesce(new.regular_meeting_day, meeting_day),
    meeting_time = case when new.regular_meeting_time is not null
      then to_char(date '2000-01-01' + new.regular_meeting_time, 'FMHH12:MI AM') else meeting_time end
    where id = new.club_id;
  return new;
end;
$$;
revoke all on function public.sync_regular_club_schedule() from public, anon, authenticated, service_role;
create trigger sync_regular_club_schedule after insert or update of regular_meeting_day, regular_meeting_time
  on public.club_configurations for each row execute function public.sync_regular_club_schedule();

create function public.ensure_upcoming_club_meetings() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  cid text := public.current_club_id();
  actor text := lower(auth.jwt() ->> 'email');
  club public.clubs%rowtype;
  config public.club_configurations%rowtype;
  today date;
  candidate date;
  weekday integer;
  available integer;
  created integer := 0;
  attempts integer := 0;
  meeting_id bigint;
  meeting_number bigint;
  saa_name text;
  saa_email text;
begin
  if auth.uid() is null or cid is null then raise exception 'Sign in with an approved club account.'; end if;
  select * into club from public.clubs where id = cid and status = 'approved';
  if not found or not (
    lower(club.president_email) = actor
    or exists (select 1 from public.excom_appointments where club_id = cid and lower(email) = actor)
    or exists (select 1 from public.member_signups where club_id = cid and lower(email) = actor and status = 'approved')
  ) then raise exception 'Sign in with an approved club account.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('club_schedule:' || cid, 0));
  select * into config from public.club_configurations where club_id = cid for share;
  if not found then
    insert into public.club_configurations(club_id, regular_meeting_day, regular_meeting_time)
      values (cid, club.meeting_day, club.meeting_time::time) returning * into config;
  end if;
  if config.regular_meeting_day is null or config.regular_meeting_time is null then
    raise exception 'Set the regular meeting day and time in Club Configurations.';
  end if;
  today := (now() at time zone club.timezone)::date;
  weekday := array_position(array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'], config.regular_meeting_day) - 1;
  candidate := today + ((weekday - extract(dow from today)::integer + 7) % 7);
  select count(*) into available from public.meetings where club_id = cid and not cancelled and meeting_date >= today;
  select greatest(count(*), coalesce(max(substring(label from '^Meeting ([0-9]+)$')::bigint), 0)) + 1
    into meeting_number from public.meetings where club_id = cid;
  select name, email into saa_name, saa_email from public.excom_appointments
    where club_id = cid and role in ('SAA', 'Ass. SAA')
    order by (role = 'SAA') desc, appointed_at desc limit 1;
  while available < config.booking_meeting_count loop
    attempts := attempts + 1;
    if attempts > 5200 then raise exception 'Could not find enough available weekly dates. Review the club schedule.'; end if;
    -- The original slot survives rescheduling; neither cancelled nor moved
    -- dates can be silently recreated by the rolling scheduler.
    if not exists (select 1 from public.meetings where club_id = cid
      and (meeting_date = candidate or regular_schedule_date = candidate)) then
      insert into public.meetings(label, meeting_date, time, club_id, regular_schedule_date, automatically_scheduled)
        values ('Meeting ' || meeting_number, candidate, to_char(date '2000-01-01' + config.regular_meeting_time, 'FMHH12:MI AM'), cid, candidate, true)
        returning id into meeting_id;
      insert into public.meeting_role_assignments(meeting_id, club_id, role_id, status, taken_by_name, taken_by_email)
        select meeting_id, cid, role_id,
          case when (role_id = 'po' and club.president_email is not null) or (role_id = 'saa' and saa_email is not null) then 'auto' else 'open' end,
          case when role_id = 'po' then coalesce(club.president_name, club.president_email) when role_id = 'saa' then saa_name end,
          case when role_id = 'po' then club.president_email when role_id = 'saa' then saa_email end
        from unnest(array['saa','po','tmod','ge','ttm','speaker-1','evaluator-1','speaker-2','evaluator-2','speaker-3','evaluator-3','timer','ah-counter','grammarian','listener']) as roles(role_id);
      available := available + 1;
      created := created + 1;
      meeting_number := meeting_number + 1;
    end if;
    candidate := candidate + 7;
  end loop;
  return created;
end;
$$;
revoke all on function public.ensure_upcoming_club_meetings() from public, anon;
grant execute on function public.ensure_upcoming_club_meetings() to authenticated;

create function public.save_club_configurations(p_booking_meeting_count integer,
  p_regular_meeting_day text, p_regular_meeting_time time)
returns public.club_configurations language plpgsql set search_path = '' as $$
declare result public.club_configurations%rowtype;
begin
  if p_booking_meeting_count is null or p_booking_meeting_count not between 1 and 52
    or p_regular_meeting_day is null or p_regular_meeting_time is null then
    raise exception 'Choose 1–52 meetings, a regular day, and a regular time.';
  end if;
  insert into public.club_configurations(club_id, booking_meeting_count, regular_meeting_day, regular_meeting_time)
    values (public.current_club_id(), p_booking_meeting_count, p_regular_meeting_day, p_regular_meeting_time)
    on conflict (club_id) do update set booking_meeting_count = excluded.booking_meeting_count,
      regular_meeting_day = excluded.regular_meeting_day, regular_meeting_time = excluded.regular_meeting_time,
      updated_at = clock_timestamp() returning * into result;
  perform public.ensure_upcoming_club_meetings();
  return result;
end;
$$;
revoke all on function public.save_club_configurations(integer, text, time) from public, anon;
grant execute on function public.save_club_configurations(integer, text, time) to authenticated;

-- Keep the proven booking guard, changing its calendar boundary only.
do $patch$
declare definition text;
begin
  definition := pg_get_functiondef('public.guard_member_meeting_booking()'::regprocedure);
  if position('(now() at time zone ''UTC'')::date' in definition) = 0 then
    raise exception 'Expected booking date checks missing; inspect the live guard before changing it.';
  end if;
  execute replace(definition, '(now() at time zone ''UTC'')::date',
    '(now() at time zone (select timezone from public.clubs where id = m.club_id))::date');
end;
$patch$;
notify pgrst, 'reload schema';
commit;
