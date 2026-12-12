begin;
alter table public.club_configurations drop constraint club_configurations_default_speaker_count_check;
alter table public.club_configurations add constraint club_configurations_default_speaker_count_check check(default_speaker_count>=1);
-- Guarded changes to inspected function bodies, preserving their other checks.
do $$
declare target record; definition text; source text; updated text;
begin
  for target in select * from (values
    ('public.save_club_configurations(integer,text,time,integer)', 'p_default_speaker_count not between 1 and 8', 'p_default_speaker_count < 1'),
    ('public.guard_member_meeting_booking()', 'new.role_id in (''po'', ''saa'')', 'new.role_id = ''po''')
  ) edits(signature,needle,replacement) loop
    select prosrc,pg_get_functiondef(oid) into strict source,definition from pg_proc where oid=target.signature::regprocedure;
    if position(target.needle in source)=0 and target.signature='public.guard_member_meeting_booking()' then
      target.needle:=replace(target.needle,', ', ',');
    end if;
    if position(target.needle in source)=0 or length(source)-length(replace(source,target.needle,''))<>length(target.needle) then raise exception 'Inspect changed guard in %',target.signature; end if;
    updated:=replace(source,target.needle,target.replacement);
    updated:=replace(updated,'1–8 speakers','a positive speaker count');
    execute replace(definition,source,updated);
  end loop;
  select prosrc,pg_get_functiondef(oid) into strict source,definition from pg_proc where oid='public.ensure_upcoming_club_meetings()'::regprocedure;
  -- Match compact and spaced live source without altering SQL comments.
  updated:=source;
  if updated !~ 'or \(role_id ?= ?''saa'' and saa_email is not null\)'
    or updated !~ 'when role_id ?= ?''saa'' then saa_name'
    or updated !~ 'when role_id ?= ?''saa'' then saa_email' then raise exception 'Inspect changed SAA scheduler seed'; end if;
  updated:=regexp_replace(updated,'or \(role_id ?= ?''saa'' and saa_email is not null\)','','g');
  updated:=regexp_replace(updated,'when role_id ?= ?''saa'' then saa_name','','g');
  updated:=regexp_replace(updated,'when role_id ?= ?''saa'' then saa_email','','g');
  execute replace(definition,source,updated);
end;
$$;
-- Open and release SAA exactly like other member-bookable roles. Booking guard
-- still enforces membership, ownership, dates, finalized state and booking window.
do $$
declare p record; using_sql text; check_sql text;
begin
  select * into strict p from pg_policies where schemaname='public' and tablename='meeting_role_assignments' and policyname='assignments update';
  using_sql:=replace(p.qual, 'ARRAY[''po''::text, ''saa''::text]', 'ARRAY[''po''::text]');
  check_sql:=replace(p.with_check, 'ARRAY[''po''::text, ''saa''::text]', 'ARRAY[''po''::text]');
  if using_sql=p.qual or check_sql=p.with_check then raise exception 'Inspect current member booking policy'; end if;
  execute format('alter policy %I on public.meeting_role_assignments using (%s) with check (%s)',p.policyname,using_sql,check_sql);
  -- Poll administration follows VPE/President, separate from per-meeting SAA logistics.
  select * into strict p from pg_policies where schemaname='public' and tablename='polls' and policyname='polls saa or president write';
  using_sql:=replace(p.qual, 'excom_appointments.role = ''SAA''::text', 'excom_appointments.role = ANY (ARRAY[''VPE''::text,''Ass. VPE''::text])');
  check_sql:=replace(p.with_check, 'excom_appointments.role = ''SAA''::text', 'excom_appointments.role = ANY (ARRAY[''VPE''::text,''Ass. VPE''::text])');
  if using_sql=p.qual or check_sql=p.with_check then raise exception 'Inspect current poll management policy'; end if;
  execute format('alter policy %I on public.polls using (%s) with check (%s)',p.policyname,using_sql,check_sql);
end;
$$;

-- Sequence regular meeting labels by chronology rather than historical row count.
create function public.sequence_meeting_label() returns trigger
language plpgsql security invoker set search_path='' as $$
declare previous_number numeric; next_number numeric; upcoming record;
begin
  if tg_op='INSERT' then
    if not new.automatically_scheduled then return new; end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('club_schedule:'||new.club_id,0));
    select substring(label from '^Meeting ([0-9]+)$')::numeric into previous_number
      from public.meetings where club_id=new.club_id and not cancelled
      and label ~ '^Meeting [0-9]+$' and meeting_date<=new.meeting_date
      order by meeting_date desc,id desc limit 1;
    new.label:='Meeting '||(coalesce(previous_number,0)+1)::text;
    return new;
  end if;
  if pg_trigger_depth()>1 or new.label !~ '^Meeting [0-9]+$' or new.meeting_date is null or new.cancelled then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('club_schedule:'||new.club_id,0));
  next_number:=substring(new.label from '^Meeting ([0-9]+)$')::numeric;
  for upcoming in select id from public.meetings
    where club_id=new.club_id and not cancelled and not finalized and label ~ '^Meeting [0-9]+$'
    and (meeting_date,id)>(new.meeting_date,new.id)
    and meeting_date>=(now() at time zone (select timezone from public.clubs where id=new.club_id))::date
    order by meeting_date,id for update loop
    next_number:=next_number+1;
    update public.meetings set label='Meeting '||next_number::text where id=upcoming.id;
  end loop;
  return new;
end;
$$;
revoke all on function public.sequence_meeting_label() from public,anon,authenticated;
create trigger sequence_new_meeting_label before insert on public.meetings for each row execute function public.sequence_meeting_label();
create trigger sequence_future_meeting_labels after update of label on public.meetings for each row execute function public.sequence_meeting_label();
-- Repair upcoming numbered sequences from each club's first upcoming regular
-- meeting, preserving its VPE-chosen number and all custom labels/history.
do $$
declare anchor record;
begin
  for anchor in select distinct on(m.club_id) m.id from public.meetings m join public.clubs c on c.id=m.club_id
    where c.status='approved' and not m.cancelled and not m.finalized and m.label ~ '^Meeting [0-9]+$'
    and m.meeting_date >= (now() at time zone c.timezone)::date
    order by m.club_id,m.meeting_date,m.id loop
    update public.meetings set label=label where id=anchor.id;
  end loop;
end;
$$;
notify pgrst,'reload schema';
commit;
