-- Owner-run fixtures: all writes roll back, including temporary appointments.
begin;
do $$
declare cid text := '__agenda_defaults_'||gen_random_uuid(); other_cid text:=cid||'_other';
  president text; durations jsonb; invalid jsonb; n integer;
begin
  select email into strict president from public.president_verifications where status='approved' limit 1;
  insert into public.clubs(id,name,president_email,status,meeting_day,meeting_time,timezone)
    values(cid,'Agenda defaults fixture',president,'approved','Thursday','5:00 PM','UTC'),
      (other_cid,'Other defaults fixture',president,'approved','Thursday','5:00 PM','UTC');
  insert into public.excom_appointments(role,name,email,appointed_by_email,club_id)
    values('VPE','Agenda defaults VPE','agenda-defaults-vpe@example.invalid',president,cid);
  insert into public.member_signups(name,email,status,club_id)
    values('Defaults member','agenda-defaults-member@example.invalid','approved',cid);
  insert into public.club_configurations(club_id) values(other_cid);
  select agenda_durations into durations from public.club_configurations where club_id=other_cid;
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","email":"agenda-defaults-vpe@example.invalid","role":"authenticated"}',true);
  set local role authenticated;
  perform public.save_club_agenda_defaults(jsonb_set(durations,'{saaAddress}','7'));
  if (select agenda_durations->>'saaAddress' from public.club_configurations where club_id=cid)<>'7' then raise exception 'FAIL: defaults not saved'; end if;
  -- Saving other club settings must preserve timings.
  perform public.save_club_configurations(1,'Thursday','17:00',2);
  if (select agenda_durations->>'saaAddress' from public.club_configurations where club_id=cid)<>'7' then raise exception 'FAIL: other settings reset durations'; end if;
  foreach invalid in array array[durations-'saaAddress',durations||'{"extra":2}',jsonb_set(durations,'{saaAddress}','0'),jsonb_set(durations,'{saaAddress}','181'),jsonb_set(durations,'{saaAddress}','1.5'),jsonb_set(durations,'{saaAddress}','"3"'),jsonb_set(durations,'{saaAddress}','null'),'[]'::jsonb] loop
    begin
      perform public.save_club_agenda_defaults(invalid);
      raise exception using errcode='ZX999',message='FAIL: invalid durations accepted';
    exception when raise_exception then
      if sqlerrm not like 'Choose whole minutes%' then raise; end if;
    end;
  end loop;
  update public.club_configurations set agenda_durations=durations where club_id=other_cid;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL: foreign defaults changed'; end if;
  reset role;
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","email":"agenda-defaults-member@example.invalid","role":"authenticated"}',true);
  set local role authenticated;
  begin
    perform public.save_club_agenda_defaults(durations);
    raise exception using errcode='ZX999',message='FAIL: member saved defaults';
  exception when insufficient_privilege then null; end;
  reset role;
  set local role anon;
  begin
    perform public.save_club_agenda_defaults(durations);
    raise exception using errcode='ZX999',message='FAIL: anonymous saved defaults';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;
select 'PASS: agenda defaults persist, preserve other settings, validate durations, deny members/anonymous, and isolate clubs' result;
rollback;
