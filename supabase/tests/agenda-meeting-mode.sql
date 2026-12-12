-- Run as postgres in the SQL Editor after the agenda meeting-mode migration.
-- All fixture rows roll back. Identity sequences can advance.
begin;
do $$
declare
  cid text;
  president text;
  mid bigint;
  foreign_mid bigint;
  foreign_cid text := '__agenda_test_' || gen_random_uuid();
  draft jsonb;
  original jsonb;
  saved public.agendas%rowtype;
  affected int;
begin
  select c.id, c.president_email into strict cid, president from public.clubs c
    where c.status = 'approved' and exists (
      select 1 from public.president_verifications p
      where lower(p.email) = lower(c.president_email) and p.status = 'approved'
    ) order by c.id limit 1;
  insert into public.meetings(label, meeting_date, club_id)
    values ('Agenda mode RLS fixture', current_date + 30, cid) returning id into mid;
  insert into public.clubs(id, name, president_email, status)
    values (foreign_cid, 'Agenda mode foreign fixture', president, 'approved');
  insert into public.meetings(label, meeting_date, club_id)
    values ('Foreign agenda fixture', current_date + 30, foreign_cid) returning id into foreign_mid;
  insert into public.member_signups(name, email, status, club_id) values
    ('Fixture SAA', 'agenda-saa@example.invalid', 'approved', cid),
    ('Fixture TMOD', 'agenda-tmod@example.invalid', 'approved', cid);
  insert into public.excom_appointments(role, name, email, appointed_by_email, club_id)
    values ('VPE', 'Fixture VPE', 'agenda-vpe@example.invalid', president, cid);
  insert into public.meeting_role_assignments(meeting_id, club_id, role_id, status, taken_by_email)
    values (mid, cid, 'saa', 'taken', 'agenda-saa@example.invalid'),
      (mid, cid, 'tmod', 'taken', 'agenda-tmod@example.invalid');
  insert into public.agendas(meeting_id, club_id, theme, word_of_day, meaning, venue)
    values (mid, cid, 'Original', '', '', 'Room A');
  select to_jsonb(a) into draft from public.agendas a where meeting_id = mid;
  original := jsonb_build_object('theme', 'Original', 'wordOfDay', '', 'meaning', '',
    'venue', 'Room A', 'meetingMode', 'Offline', 'meetingLink', '');

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","email":"agenda-saa@example.invalid","role":"authenticated"}', true);
  set local role authenticated;
  perform public.save_saa_agenda_details(mid, 'Online', 'https://example.invalid/saa', '');
  begin
    perform public.save_saa_agenda_details(mid, 'Hybrid', 'javascript:alert(1)', 'Room A');
    raise exception using errcode = 'ZX999', message = 'FAIL: unsafe link accepted';
  exception when raise_exception then
    if sqlerrm not like 'Enter a valid%' then raise; end if;
  end;
  begin
    perform public.save_saa_agenda_details(foreign_mid, 'Offline', '', 'Room A');
    raise exception using errcode = 'ZX999', message = 'FAIL: cross-club write accepted';
  exception when raise_exception then
    if sqlerrm not like 'This meeting is unavailable%' then raise; end if;
  end;
  update public.agendas set theme = 'Unauthorized' where meeting_id = mid;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'FAIL: SAA changed an unrelated agenda field'; end if;
  reset role;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002","email":"agenda-tmod@example.invalid","role":"authenticated"}', true);
  set local role authenticated;
  begin
    perform public.save_saa_agenda_details(mid, 'Offline', '', 'Wrong room');
    raise exception using errcode = 'ZX999', message = 'FAIL: wrong role accepted';
  exception when raise_exception then
    if sqlerrm not like 'Only the SAA assigned%' then raise; end if;
  end;
  reset role;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003","email":"agenda-vpe@example.invalid","role":"authenticated"}', true);
  set local role authenticated;
  saved := public.save_agenda_draft(draft || '{"others":"Unrelated VPE edit"}'::jsonb, original);
  if saved.meeting_mode <> 'Online' or saved.meeting_link <> 'https://example.invalid/saa' then
    raise exception 'FAIL: unrelated VPE edit erased SAA contribution';
  end if;
  draft := to_jsonb(saved) || '{"meeting_mode":"Hybrid","meeting_link":"https://example.invalid/vpe","venue":"Room B"}'::jsonb;
  saved := public.save_agenda_draft(draft, original);
  if saved.meeting_mode <> 'Hybrid' or saved.meeting_link <> 'https://example.invalid/vpe' or saved.venue <> 'Room B' then
    raise exception 'FAIL: explicit VPE override failed';
  end if;
  reset role;
  perform set_config('request.jwt.claims', '{}', true);
  begin
    set local role anon;
    perform public.save_saa_agenda_details(mid, 'Offline', '', 'Room A');
    raise exception using errcode = 'ZX999', message = 'FAIL: anonymous caller accepted';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
select 'PASS: SAA writes, VPE overrides, concurrent header preservation, and role/club/anonymous isolation' as result;
rollback;
