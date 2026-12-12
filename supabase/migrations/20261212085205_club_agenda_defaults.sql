begin;
-- A bounded, complete map of segment durations; existing agendas are untouched.
create function public.valid_agenda_durations(value jsonb)
returns boolean language sql immutable parallel safe set search_path='' as $$
  select case when jsonb_typeof(value) <> 'object' then false else
    value ?& array['openingNetworking','saaAddress','presidingAddress','tmodOpening','taglIntroduction','evaluatorIntroduction','speechGuidelines','speakerIntroduction','speechDelivery','tableTopicsIntroduction','tableTopics','geIntroduction','generalEvaluation','tmodClosing','presidingClosing','closingNetworking']
    and (select count(*)=16 from jsonb_object_keys(value))
    and not exists(select 1 from jsonb_each(value) entry
      where jsonb_typeof(entry.value) <> 'number' or entry.value::text !~ '^[0-9]+$'
        or entry.value < '1'::jsonb or entry.value > '180'::jsonb)
  end;
$$;
alter table public.club_configurations add column agenda_durations jsonb not null
  default '{"openingNetworking":15,"saaAddress":3,"presidingAddress":4,"tmodOpening":4,"taglIntroduction":5,"evaluatorIntroduction":1,"speechGuidelines":1,"speakerIntroduction":1,"speechDelivery":8,"tableTopicsIntroduction":1,"tableTopics":30,"geIntroduction":6,"generalEvaluation":28,"tmodClosing":5,"presidingClosing":10,"closingNetworking":10}'::jsonb
  constraint club_configurations_agenda_durations_check check(public.valid_agenda_durations(agenda_durations));
-- Reuse the existing club-scoped VPE/President RLS, with caller privileges.
create function public.save_club_agenda_defaults(p_durations jsonb)
returns public.club_configurations language plpgsql security invoker set search_path='' as $$
declare result public.club_configurations%rowtype;
begin
  if p_durations is null or not public.valid_agenda_durations(p_durations) then
    raise exception 'Choose whole minutes between 1 and 180 for every agenda segment.';
  end if;
  insert into public.club_configurations(club_id,agenda_durations)
    values(public.current_club_id(),p_durations)
    on conflict(club_id) do update set agenda_durations=excluded.agenda_durations,
      updated_at=clock_timestamp() returning * into result;
  return result;
end;
$$;
revoke all on function public.valid_agenda_durations(jsonb) from public,anon;
grant execute on function public.valid_agenda_durations(jsonb) to authenticated,service_role;
revoke all on function public.save_club_agenda_defaults(jsonb) from public,anon;
grant execute on function public.save_club_agenda_defaults(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
