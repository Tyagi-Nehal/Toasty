-- Run as postgres after the schedule migration. All fixtures roll back.
begin;
do $$
declare
  cid text := '__schedule_test_' || gen_random_uuid();
  president text;
  zone text := 'Pacific/Kiritimati';
  today date := (now() at time zone 'Pacific/Kiritimati')::date;
  weekdays text[] := array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  day text;
  next_day text;
  original_slot date;
  mid bigint;
  far_mid bigint;
  n integer;
  affected integer;
begin
  day := weekdays[extract(dow from today)::integer + 1];
  next_day := weekdays[(extract(dow from today)::integer + 1) % 7 + 1];
  select email into strict president from public.president_verifications where status = 'approved' limit 1;
  insert into public.clubs(id, name, president_email, status, meeting_day, meeting_time, timezone)
    values (cid, 'Schedule fixture', president, 'approved', day, '9:00 AM', zone);
  insert into public.excom_appointments(role, name, email, appointed_by_email, club_id) values
    ('VPE', 'Fixture VPE', 'schedule-vpe@example.invalid', president, cid),
    ('SAA', 'Fixture SAA', 'schedule-saa@example.invalid', president, cid);
  insert into public.member_signups(name, email, status, club_id)
    values ('Fixture member', 'schedule-member@example.invalid', 'approved', cid);
  insert into public.members(name, email, club_id, is_active, membership_end)
    values ('Fixture member', 'schedule-member@example.invalid', cid, true, today + 365);

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","email":"schedule-vpe@example.invalid","role":"authenticated"}', true);
  set local role authenticated;
  perform public.save_club_configurations(3, day, '09:00');
  select count(*) into n from public.meetings where club_id = cid and not cancelled and meeting_date >= today;
  if n <> 3 then raise exception 'FAIL: did not create the configured number of meetings'; end if;
  if exists (select 1 from public.meetings where club_id = cid and
    (time <> '9:00 AM' or extract(dow from meeting_date) <> extract(dow from today))) then
    raise exception 'FAIL: generated date or regular time is wrong';
  end if;
  select count(*) into n from public.meeting_role_assignments where club_id = cid;
  if n <> 45 then raise exception 'FAIL: generated meetings are missing role slots'; end if;
  if exists (select 1 from public.meeting_role_assignments where club_id = cid and role_id = 'saa'
    and taken_by_email is distinct from 'schedule-saa@example.invalid') then
    raise exception 'FAIL: standing SAA was not initialized';
  end if;
  n := public.ensure_upcoming_club_meetings();
  if n <> 0 then raise exception 'FAIL: repeated load created duplicate meetings'; end if;
  update public.meetings set cancelled = true where club_id = cid and meeting_date = today;
  n := public.ensure_upcoming_club_meetings();
  if n <> 1 then raise exception 'FAIL: cancelled meeting was not replaced in the window'; end if;
  if exists (select 1 from public.meetings where club_id = cid and meeting_date = today and not cancelled) then
    raise exception 'FAIL: cancelled date was recreated';
  end if;
  original_slot := today + 7;
  update public.meetings set meeting_date = meeting_date + 1 where club_id = cid and meeting_date = original_slot;
  perform public.save_club_configurations(4, day, '09:00');
  if exists (select 1 from public.meetings where club_id = cid and meeting_date = original_slot) then
    raise exception 'FAIL: rescheduled original date was recreated';
  end if;
  perform public.save_club_configurations(5, next_day, '10:30');
  if not exists (select 1 from public.meetings where club_id = cid and time = '10:30 AM'
    and extract(dow from meeting_date) = extract(dow from today + 1)) then
    raise exception 'FAIL: new meeting did not use the updated regular schedule';
  end if;
  if not exists (select 1 from public.clubs where id = cid and meeting_day = next_day and meeting_time = '10:30 AM') then
    raise exception 'FAIL: public club schedule was not synchronized';
  end if;
  reset role;
  insert into public.meetings(label, meeting_date, club_id) values ('Beyond fixture window', today + 100, cid)
    returning id into far_mid;
  insert into public.meeting_role_assignments(meeting_id, club_id, role_id) values (far_mid, cid, 'timer');

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","email":"schedule-member@example.invalid","role":"authenticated"}', true);
  set local role authenticated;
  begin
    perform public.save_club_configurations(2, day, '09:00');
    raise exception using errcode = 'ZX999', message = 'FAIL: member saved VPE configurations';
  exception when insufficient_privilege then null;
  end;
  select id into strict mid from public.meetings where club_id = cid and not cancelled and meeting_date >= today order by meeting_date, id limit 1;
  update public.meeting_role_assignments set status = 'taken', taken_by_email = 'schedule-member@example.invalid'
    where meeting_id = mid and role_id = 'timer';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'FAIL: generated meeting could not be booked'; end if;
  begin
    update public.meeting_role_assignments set status = 'taken', taken_by_email = 'schedule-member@example.invalid'
      where meeting_id = far_mid and role_id = 'timer';
    raise exception using errcode = 'ZX999', message = 'FAIL: booking beyond configured window succeeded';
  exception when raise_exception then
    if sqlerrm not like 'This meeting is outside%' then raise; end if;
  end;
  reset role;
  begin
    insert into public.clubs(id, name, president_email, timezone)
      values (cid || '_invalid_zone', 'Invalid zone fixture', president, 'Invalid/Timezone');
    raise exception using errcode = 'ZX999', message = 'FAIL: invalid registration timezone accepted';
  exception when raise_exception then
    if sqlerrm not like 'Choose a valid IANA%' then raise; end if;
  end;
  perform set_config('request.jwt.claims', '{}', true);
  begin
    set local role anon;
    perform public.ensure_upcoming_club_meetings();
    raise exception using errcode = 'ZX999', message = 'FAIL: anonymous scheduler accepted';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
select 'PASS: weekly creation, complete role slots, club-local dates, cancelled/rescheduled preservation, and VPE/member isolation' as result;
rollback;
