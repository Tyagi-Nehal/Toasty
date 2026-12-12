-- Run as postgres after the pair RPC migration. All fixture records roll back.
begin;
do $$
declare
  cid text := '__pair_test_'||gen_random_uuid();
  other_cid text := cid||'_other';
  president text;
  mid bigint;
  other_mid bigint;
  finalized_mid bigint;
  cancelled_mid bigint;
  number integer;
  n integer;
  snapshot jsonb;
  target bigint;
begin
  select email into strict president from public.president_verifications where status='approved' limit 1;
  insert into public.clubs(id,name,president_email,status) values
    (cid,'Pair fixture',president,'approved'),(other_cid,'Other pair fixture',president,'approved');
  insert into public.excom_appointments(role,name,email,appointed_by_email,club_id) values
    ('VPE','Pair VPE','pair-vpe@example.invalid',president,cid),
    ('Ass. VPE','Pair associate','pair-associate@example.invalid',president,cid),
    ('VPE','Other pair VPE','pair-other@example.invalid',president,other_cid);
  insert into public.member_signups(name,email,status,club_id) values('Pair member','pair-member@example.invalid','approved',cid);
  insert into public.meetings(label,meeting_date,club_id) values('Pair fixture',current_date+30,cid) returning id into mid;
  insert into public.meetings(label,meeting_date,club_id) values('Other pair fixture',current_date+30,other_cid) returning id into other_mid;
  insert into public.meetings(label,meeting_date,club_id,finalized) values('Finalized pair fixture',current_date+30,cid,true) returning id into finalized_mid;
  insert into public.meetings(label,meeting_date,club_id,cancelled) values('Cancelled pair fixture',current_date+30,cid,true) returning id into cancelled_mid;
  insert into public.meeting_role_assignments(meeting_id,club_id,role_id)
    select mid,cid,kind||'-'||slot from generate_series(1,3) slot cross join (values('speaker'),('evaluator')) kinds(kind);
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","email":"pair-vpe@example.invalid","role":"authenticated"}',true);
  set local role authenticated;
  if public.add_meeting_speaker_pair(mid)<>4 or public.add_meeting_speaker_pair(mid)<>5 then
    raise exception 'FAIL: next speaker numbering'; end if;
  select jsonb_object_agg(role_id,jsonb_build_object('status',status,'name',nullif(taken_by_name,''),'email',nullif(taken_by_email,''))) into snapshot
    from public.meeting_role_assignments where meeting_id=mid and role_id in ('speaker-2','evaluator-2');
  perform public.remove_meeting_speaker_pair(mid,2,snapshot);
  if exists(select 1 from public.meeting_role_assignments where meeting_id=mid and role_id in('speaker-2','evaluator-2')) then
    raise exception 'FAIL: paired removal'; end if;
  if public.add_meeting_speaker_pair(mid)<>6 then raise exception 'FAIL: gap reused instead of max+1'; end if;
  for number in 7..9 loop
    if public.add_meeting_speaker_pair(mid)<>number then raise exception 'FAIL: numbering stopped at catalog limit'; end if;
  end loop;
  -- Pairing a legacy evaluator must preserve its assignment.
  insert into public.meeting_role_assignments(meeting_id,club_id,role_id,status,taken_by_name,taken_by_email)
    values(mid,cid,'evaluator-10','auto','Legacy evaluator','legacy@example.invalid');
  if public.add_meeting_speaker_pair(mid)<>10 then raise exception 'FAIL: next speaker with orphan evaluator'; end if;
  if not exists(select 1 from public.meeting_role_assignments where meeting_id=mid and role_id='evaluator-10'
    and taken_by_email='legacy@example.invalid') then raise exception 'FAIL: existing evaluator assignment overwritten'; end if;
  select jsonb_object_agg(role_id,jsonb_build_object('status',status,'name',nullif(taken_by_name,''),'email',nullif(taken_by_email,''))) into snapshot
    from public.meeting_role_assignments where meeting_id=mid and role_id in ('speaker-4','evaluator-4');
  update public.meeting_role_assignments set status='auto',taken_by_name='New evaluator',taken_by_email='new@example.invalid'
    where meeting_id=mid and role_id='evaluator-4';
  begin
    perform public.remove_meeting_speaker_pair(mid,4,snapshot);
    raise exception using errcode='ZX999',message='FAIL: stale confirmation deleted new assignment';
  exception when raise_exception then if sqlerrm not like 'Assignments changed%' then raise; end if;
  end;
  select count(*) into n from public.meeting_role_assignments where meeting_id=mid and role_id in('speaker-4','evaluator-4');
  if n<>2 then raise exception 'FAIL: stale removal partially changed pair'; end if;
  select jsonb_object_agg(role_id,jsonb_build_object('status',status,'name',nullif(taken_by_name,''),'email',nullif(taken_by_email,''))) into snapshot
    from public.meeting_role_assignments where meeting_id=mid and role_id in ('speaker-4','evaluator-4');
  perform public.remove_meeting_speaker_pair(mid,4,snapshot);
  foreach target in array array[other_mid,finalized_mid,cancelled_mid] loop
    begin
      perform public.add_meeting_speaker_pair(target);
      raise exception using errcode='ZX999',message='FAIL: unavailable meeting changed';
    exception when raise_exception then if sqlerrm not like 'This meeting is unavailable%' then raise; end if;
    end;
    begin
      perform public.remove_meeting_speaker_pair(target,1,'{}');
      raise exception using errcode='ZX999',message='FAIL: unavailable meeting removal';
    exception when raise_exception then if sqlerrm not like 'This meeting is unavailable%' then raise; end if;
    end;
  end loop;
  reset role;
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","email":"pair-associate@example.invalid","role":"authenticated"}',true);
  set local role authenticated;
  if public.add_meeting_speaker_pair(mid)<>11 then raise exception 'FAIL: Associate VPE cannot add pair'; end if;
  reset role;
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","email":"pair-member@example.invalid","role":"authenticated"}',true);
  set local role authenticated;
  begin
    perform public.add_meeting_speaker_pair(mid);
    raise exception using errcode='ZX999',message='FAIL: member added pair';
  exception when raise_exception then if sqlerrm not like 'Only your club VPE%' then raise; end if;
  end;
  begin
    perform public.remove_meeting_speaker_pair(mid,1,'{}');
    raise exception using errcode='ZX999',message='FAIL: member removed pair';
  exception when raise_exception then if sqlerrm not like 'Only your club VPE%' then raise; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims','{}',true);
  set local role anon;
  begin
    perform public.add_meeting_speaker_pair(mid);
    raise exception using errcode='ZX999',message='FAIL: anonymous pair add';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
select 'PASS: atomic speaker/evaluator pairs, numbering gaps and 9+, legacy assignments, stale removal protection, finalized/cancelled/foreign meetings, and officer authorization' result;
rollback;
