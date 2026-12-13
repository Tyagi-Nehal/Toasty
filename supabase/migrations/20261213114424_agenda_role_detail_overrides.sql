begin;
set local lock_timeout = '5s';

alter table public.agendas
  add column vpe_overridden_fields text[] not null default '{}';

-- Extend the deployed functions in place, retaining existing grants and
-- assignment, invitation, officer, and club checks.
do $migration$
declare
  signature regprocedure;
  definition text;
  replacement text;
  marker constant text := 'on conflict\s*\(meeting_id\)\s+do update set';
begin
  for signature, replacement in
    select 'public.save_agenda_draft(jsonb,jsonb)'::regprocedure, $draft$
      case when p_original is null then '{}'::text[] else array(
        select field
        from (values
          ('theme', 'theme'), ('word_of_day', 'wordOfDay'), ('meaning', 'meaning'),
          ('meeting_mode', 'meetingMode'), ('meeting_link', 'meetingLink'), ('venue', 'venue')
        ) as details(field, original_key)
        where field = any(agendas.vpe_overridden_fields)
          or (p_row ? field
            and (p_row->>field) is distinct from (p_original->>original_key)
            and (p_row->>field) is distinct from (to_jsonb(agendas)->>field))
      ) end$draft$
    union all
    select 'public.save_role_agenda_details(bigint,text,text,text)'::regprocedure, $roles$
      array(select field from unnest(agendas.vpe_overridden_fields) as details(field)
        where not (
          (p_role = 'tmod' and field = 'theme' and excluded.theme is distinct from agendas.theme)
          or (p_role = 'grammarian' and field = 'word_of_day' and excluded.word_of_day is distinct from agendas.word_of_day)
          or (p_role = 'grammarian' and field = 'meaning' and excluded.meaning is distinct from agendas.meaning)
        ))$roles$
    union all
    select 'public.save_saa_agenda_details(bigint,text,text,text)'::regprocedure, $saa$
      array(select field from unnest(agendas.vpe_overridden_fields) as details(field)
        where not (
          (field = 'meeting_mode' and excluded.meeting_mode is distinct from agendas.meeting_mode)
          or (field = 'meeting_link' and excluded.meeting_link is distinct from agendas.meeting_link)
          or (field = 'venue' and excluded.venue is distinct from agendas.venue)
        ))$saa$
  loop
    definition := pg_get_functiondef(signature);
    if definition !~* marker then
      raise exception 'Expected agenda upsert in %', signature;
    end if;
    execute regexp_replace(definition, marker,
      'on conflict (meeting_id) do update set vpe_overridden_fields = ' || replacement || ',', 'i');
  end loop;
end;
$migration$;

notify pgrst, 'reload schema';
commit;
