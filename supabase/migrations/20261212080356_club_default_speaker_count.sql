-- Add a club default for newly created meetings. Never resize existing role boards.
begin;
alter table public.club_configurations
  add column default_speaker_count integer not null default 3
  constraint club_configurations_default_speaker_count_check check (default_speaker_count between 1 and 8);

-- Change only the role seed in the inspected scheduler; preserve its current
-- authorization, timezone, cancellation, and rescheduling behavior verbatim.
do $patch$
declare
  definition text := pg_get_functiondef('public.ensure_upcoming_club_meetings()'::regprocedure);
  old_roles text := $roles$array['saa','po','tmod','ge','ttm','speaker-1','evaluator-1','speaker-2','evaluator-2','speaker-3','evaluator-3','timer','ah-counter','grammarian','listener']$roles$;
  new_roles text := $roles$(array['saa','po','tmod','ge','ttm','timer','ah-counter','grammarian','listener'] || array(
    select kind || '-' || n from generate_series(1, config.default_speaker_count) n
      cross join (values ('speaker'), ('evaluator')) pair(kind)
  ))$roles$;
begin
  if position(old_roles in definition) = 0
    or length(definition) - length(replace(definition, old_roles, '')) <> length(old_roles) then
    raise exception 'Expected scheduler role seed missing or ambiguous; inspect live state before changing it.';
  end if;
  execute replace(definition, old_roles, new_roles);
end;
$patch$;

-- One RPC signature, with an optional count for older deployed clients.
-- Omitting the count preserves the saved default instead of resetting it to 3.
drop function public.save_club_configurations(integer, text, time);
create function public.save_club_configurations(p_booking_meeting_count integer,
  p_regular_meeting_day text, p_regular_meeting_time time, p_default_speaker_count integer default null)
returns public.club_configurations language plpgsql security invoker set search_path = '' as $$
declare result public.club_configurations%rowtype;
begin
  if p_booking_meeting_count is null or p_booking_meeting_count not between 1 and 52
    or p_regular_meeting_day is null or p_regular_meeting_time is null
    or (p_default_speaker_count is not null and p_default_speaker_count not between 1 and 8) then
    raise exception 'Choose 1–52 meetings, 1–8 speakers, a regular day, and a regular time.';
  end if;
  insert into public.club_configurations(club_id, booking_meeting_count, regular_meeting_day, regular_meeting_time, default_speaker_count)
    values (public.current_club_id(), p_booking_meeting_count, p_regular_meeting_day, p_regular_meeting_time, coalesce(p_default_speaker_count, 3))
    on conflict (club_id) do update set booking_meeting_count = excluded.booking_meeting_count,
      regular_meeting_day = excluded.regular_meeting_day, regular_meeting_time = excluded.regular_meeting_time,
      default_speaker_count = coalesce(p_default_speaker_count, club_configurations.default_speaker_count),
      updated_at = clock_timestamp() returning * into result;
  perform public.ensure_upcoming_club_meetings();
  return result;
end;
$$;
revoke all on function public.save_club_configurations(integer, text, time, integer) from public, anon;
grant execute on function public.save_club_configurations(integer, text, time, integer) to authenticated;
notify pgrst, 'reload schema';
commit;
