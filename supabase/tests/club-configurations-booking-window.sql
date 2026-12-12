-- Run as postgres in SQL Editor. Fixture rows all roll back; sequences may advance.
begin;
do $$
declare
  cid text := '__booking_test_' || gen_random_uuid();
  foreign_cid text := '__booking_foreign_' || gen_random_uuid();
  president text;
  mids bigint[] := '{}';
  mid bigint;
  cancelled_mid bigint;
  foreign_mid bigint;
  affected int;
  i int;
begin
  select email into strict president from public.president_verifications where status = 'approved' limit 1;
  insert into public.clubs(id, name, president_email, status, timezone) values
    (cid, 'Booking fixture', president, 'approved', 'UTC'), (foreign_cid, 'Foreign fixture', president, 'approved', 'UTC');
  insert into public.club_configurations(club_id) values (cid), (foreign_cid);
  insert into public.excom_appointments(role, name, email, appointed_by_email, club_id)
    values ('VPE', 'Fixture VPE', 'booking-vpe@example.invalid', president, cid);
  insert into public.member_signups(name, email, status, club_id)
    values ('Fixture member', 'booking-member@example.invalid', 'approved', cid);
  insert into public.members(name, email, club_id, is_active, membership_end)
    values ('Fixture member', 'booking-member@example.invalid', cid, true, current_date + 365);
  for i in 0..3 loop
    insert into public.meetings(label, meeting_date, club_id)
      values ('Booking fixture ' || i, (now() at time zone 'UTC')::date + i, cid) returning id into mid;
    mids := array_append(mids, mid);
    insert into public.meeting_role_assignments(meeting_id, club_id, role_id)
      values (mid, cid, 'timer'), (mid, cid, 'grammarian');
  end loop;
  insert into public.meetings(label, meeting_date, club_id, cancelled)
    values ('Cancelled fixture', (now() at time zone 'UTC')::date, cid, true) returning id into cancelled_mid;
  insert into public.meeting_role_assignments(meeting_id, club_id, role_id) values (cancelled_mid, cid, 'timer');
  insert into public.meetings(label, meeting_date, club_id)
    values ('Foreign fixture', current_date + 1, foreign_cid) returning id into foreign_mid;
  insert into public.meeting_role_assignments(meeting_id, club_id, role_id) values (foreign_mid, foreign_cid, 'timer');

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","email":"booking-member@example.invalid","role":"authenticated"}', true);
  set local role authenticated;
  update public.club_configurations set booking_meeting_count = 5 where club_id = cid;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'FAIL: member changed club configuration'; end if;
  if exists (select 1 from public.club_configurations where club_id = foreign_cid) then
    raise exception 'FAIL: foreign configuration readable';
  end if;
  update public.meeting_role_assignments set status = 'taken', taken_by_email = 'booking-member@example.invalid'
    where meeting_id = mids[1] and role_id = 'timer';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'FAIL: first meeting booking failed'; end if;
  begin
    update public.meeting_role_assignments set status = 'taken', taken_by_email = 'booking-member@example.invalid'
      where meeting_id = mids[2] and role_id = 'timer';
    raise exception using errcode = 'ZX999', message = 'FAIL: second meeting allowed with default window 1';
  exception when raise_exception then
    if sqlerrm not like 'This meeting is outside%' then raise; end if;
  end;
  begin
    update public.meeting_role_assignments set status = 'auto', taken_by_email = 'booking-member@example.invalid'
      where meeting_id = mids[4] and role_id = 'timer';
    raise exception using errcode = 'ZX999', message = 'FAIL: auto-status bypass accepted';
  exception when raise_exception then
    if sqlerrm not like 'This role is not available%' then raise; end if;
  end;
  reset role;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","email":"booking-vpe@example.invalid","role":"authenticated"}', true);
  set local role authenticated;
  update public.club_configurations set booking_meeting_count = 3 where club_id = cid;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'FAIL: VPE could not configure booking count'; end if;
  update public.club_configurations set booking_meeting_count = 3 where club_id = foreign_cid;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'FAIL: VPE changed another club configuration'; end if;
  begin
    update public.club_configurations set booking_meeting_count = 0 where club_id = cid;
    raise exception using errcode = 'ZX999', message = 'FAIL: zero count accepted';
  exception when check_violation then null;
  end;
  -- Officers retain their deliberate assignment path outside the member window.
  update public.meeting_role_assignments set status = 'auto', taken_by_email = 'booking-member@example.invalid'
    where meeting_id = mids[4] and role_id = 'timer';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'FAIL: VPE override outside member window failed'; end if;
  reset role;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","email":"booking-member@example.invalid","role":"authenticated"}', true);
  set local role authenticated;
  for i in 2..3 loop
    update public.meeting_role_assignments set status = 'taken', taken_by_email = 'booking-member@example.invalid'
      where meeting_id = mids[i] and role_id = 'timer';
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'FAIL: configured future booking failed'; end if;
  end loop;
  update public.meeting_role_assignments set accepted_at = now() where meeting_id = mids[4] and role_id = 'timer';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'FAIL: existing assignment confirmation failed'; end if;
  begin
    update public.meeting_role_assignments set status = 'taken', taken_by_email = 'booking-member@example.invalid'
      where meeting_id = mids[2] and role_id = 'grammarian';
    raise exception using errcode = 'ZX999', message = 'FAIL: second role in one meeting accepted';
  exception when raise_exception then
    if sqlerrm not like 'You already have%' then raise; end if;
  end;
  begin
    update public.meeting_role_assignments set status = 'taken', taken_by_email = 'booking-member@example.invalid'
      where meeting_id = cancelled_mid and role_id = 'timer';
    raise exception using errcode = 'ZX999', message = 'FAIL: cancelled meeting booking accepted';
  exception when raise_exception then
    if sqlerrm not like 'This meeting is not open%' then raise; end if;
  end;
  update public.meeting_role_assignments set status = 'taken', taken_by_email = 'booking-member@example.invalid'
    where meeting_id = foreign_mid and role_id = 'timer';
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'FAIL: cross-club booking accepted'; end if;
  reset role;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","email":"booking-vpe@example.invalid","role":"authenticated"}', true);
  set local role authenticated;
  update public.club_configurations set booking_meeting_count = 1 where club_id = cid;
  reset role;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","email":"booking-member@example.invalid","role":"authenticated"}', true);
  set local role authenticated;
  if not exists (select 1 from public.meeting_role_assignments where meeting_id = mids[2] and status = 'taken') then
    raise exception 'FAIL: reducing window removed existing booking';
  end if;
  update public.meeting_role_assignments set status = 'open', taken_by_email = null
    where meeting_id = mids[2] and role_id = 'timer';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'FAIL: existing out-of-window decline failed'; end if;
  begin
    update public.meeting_role_assignments set status = 'taken', taken_by_email = 'booking-member@example.invalid'
      where meeting_id = mids[2] and role_id = 'timer';
    raise exception using errcode = 'ZX999', message = 'FAIL: reduced window ignored';
  exception when raise_exception then
    if sqlerrm not like 'This meeting is outside%' then raise; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', '{}', true);
  begin
    set local role anon;
    perform 1 from public.club_configurations;
    raise exception using errcode = 'ZX999', message = 'FAIL: anonymous configurations accessible';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
select 'PASS: VPE configuration, rolling booking window, existing assignments, and club/role isolation' as result;
rollback;
