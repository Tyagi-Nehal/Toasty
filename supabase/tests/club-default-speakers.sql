-- Run as postgres after the speaker-count migration. Fixture data rolls back.
begin;
do $$
declare
  cid text := '__speaker_test_' || gen_random_uuid();
  other_cid text := cid || '_other';
  president text;
  day text := (array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'])[extract(dow from current_date)::integer + 1];
  mid bigint;
  first_mid bigint;
  n integer;
  affected integer;
  expected integer;
begin
  select email into strict president from public.president_verifications where status = 'approved' limit 1;
  insert into public.clubs(id,name,president_email,status,meeting_day,meeting_time,timezone)
    values (cid,'Speaker fixture',president,'approved',day,'9:00 AM','UTC'),
      (other_cid,'Other speaker fixture',president,'approved',day,'9:00 AM','UTC');
  insert into public.excom_appointments(role,name,email,appointed_by_email,club_id) values
    ('VPE','Speaker VPE','speaker-vpe@example.invalid',president,cid),
    ('Ass. VPE','Speaker associate','speaker-associate@example.invalid',president,cid);
  insert into public.member_signups(name,email,status,club_id)
    values ('Speaker member','speaker-member@example.invalid','approved',cid);
  insert into public.club_configurations(club_id) values(other_cid);
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","email":"speaker-vpe@example.invalid","role":"authenticated"}',true);
  set local role authenticated;

  -- First use retains the standard 3 pairs when an older client omits the field.
  perform public.save_club_configurations(1,day,'09:00');
  select id into strict first_mid from public.meetings where club_id=cid;
  select count(*) into n from public.meeting_role_assignments where meeting_id=first_mid;
  if n<>15 then raise exception 'FAIL: default 3 pairs not preserved'; end if;
  update public.meeting_role_assignments set status='auto',taken_by_email='existing@example.invalid',taken_by_name='Existing assignee'
    where meeting_id=first_mid and role_id='speaker-1';

  -- New weekly meetings get only N exact pairs and all 9 other standard roles.
  foreach expected in array array[2,4,1,8] loop
    select count(*)+1 into n from public.meetings where club_id=cid;
    perform public.save_club_configurations(n,day,'09:00',expected);
    select id into strict mid from public.meetings where club_id=cid order by meeting_date desc,id desc limit 1;
    select count(*) into n from public.meeting_role_assignments where meeting_id=mid;
    if n<>9+2*expected then raise exception 'FAIL: incorrect total role slots for % speakers',expected; end if;
    if exists(select 1 from generate_series(1,expected) slot where not exists(
      select 1 from public.meeting_role_assignments where meeting_id=mid and role_id='speaker-'||slot)
      or not exists(select 1 from public.meeting_role_assignments where meeting_id=mid and role_id='evaluator-'||slot)) then
      raise exception 'FAIL: a speaker/evaluator pair is missing';
    end if;
    if exists(select 1 from public.meeting_role_assignments where meeting_id=mid
      and role_id ~ '^(speaker|evaluator)-' and split_part(role_id,'-',2)::integer>expected) then
      raise exception 'FAIL: extra speaker or evaluator slots were opened';
    end if;
  end loop;
  select count(*) into n from public.meeting_role_assignments where meeting_id=first_mid;
  if n<>15 or not exists(select 1 from public.meeting_role_assignments where meeting_id=first_mid
    and role_id='speaker-1' and taken_by_email='existing@example.invalid') then
    raise exception 'FAIL: existing meeting or booking changed';
  end if;
  perform public.save_club_configurations(6,day,'09:00');
  if (select default_speaker_count from public.club_configurations where club_id=cid)<>8 then
    raise exception 'FAIL: older client reset the configured speaker count';
  end if;
  if public.ensure_upcoming_club_meetings()<>0 then raise exception 'FAIL: repeated load created meetings'; end if;
  foreach n in array array[0,9,-1] loop
    begin
      perform public.save_club_configurations(6,day,'09:00',n);
      raise exception using errcode='ZX999',message='FAIL: invalid speaker count accepted';
    exception when raise_exception then
      if sqlerrm not like 'Choose 1%' then raise; end if;
    end;
  end loop;
  update public.club_configurations set default_speaker_count=2 where club_id=other_cid;
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'FAIL: foreign club changed'; end if;
  reset role;
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","email":"speaker-associate@example.invalid","role":"authenticated"}',true);
  set local role authenticated;
  perform public.save_club_configurations(6,day,'09:00',2);
  reset role;
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","email":"speaker-member@example.invalid","role":"authenticated"}',true);
  set local role authenticated;
  if (select count(*) from public.club_configurations where club_id in(cid,other_cid))<>1 then
    raise exception 'FAIL: member cannot read own config or can read foreign config';
  end if;
  begin
    perform public.save_club_configurations(6,day,'09:00',3);
    raise exception using errcode='ZX999',message='FAIL: member changed speaker count';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform set_config('request.jwt.claims','{}',true);
  set local role anon;
  begin
    perform public.save_club_configurations(1,day,'09:00',3);
    raise exception using errcode='ZX999',message='FAIL: anonymous configuration save';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
select 'PASS: exact speaker/evaluator pairs, bounds, existing bookings, legacy clients, VPE/associate/member/anonymous authorization, and club isolation' result;
rollback;
