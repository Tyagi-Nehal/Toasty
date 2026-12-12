begin;
-- Both RPCs run as the caller and retain the existing club-scoped officer RLS.
create function public.add_meeting_speaker_pair(p_meeting_id bigint)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  cid text := public.current_club_id();
  actor text := lower(auth.jwt()->>'email');
  next_number numeric;
  slot integer;
begin
  if auth.uid() is null or not exists(select 1 from public.clubs c where c.id=cid and c.status='approved'
    and (lower(c.president_email)=actor or exists(select 1 from public.excom_appointments a
      where a.club_id=cid and lower(a.email)=actor and a.role in ('VPE','Ass. VPE')))) then
    raise exception 'Only your club VPE or President can change speaker pairs.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('meeting_role_pairs:'||p_meeting_id,0));
  -- SHARE blocks finalization without conflicting with the booking guard's SHARE lock.
  perform 1 from public.meetings where id=p_meeting_id and club_id=cid and not cancelled and not finalized for share;
  if not found then raise exception 'This meeting is unavailable or finalized. Refresh the role board.'; end if;
  select coalesce(max(substring(role_id from '^speaker-([1-9][0-9]*)$')::numeric),0)+1
    into next_number from public.meeting_role_assignments where meeting_id=p_meeting_id and club_id=cid;
  if next_number>2147483647 then raise exception 'Speaker numbering is too large. Review the role board.'; end if;
  slot := next_number::integer;
  insert into public.meeting_role_assignments(meeting_id,club_id,role_id,status)
    values(p_meeting_id,cid,'speaker-'||slot,'open'),(p_meeting_id,cid,'evaluator-'||slot,'open')
    on conflict(meeting_id,role_id) do nothing;
  -- An older standalone evaluator, including its assignee, is preserved.
  if (select count(*) from public.meeting_role_assignments where meeting_id=p_meeting_id
    and club_id=cid and role_id in ('speaker-'||slot,'evaluator-'||slot))<>2 then
    raise exception 'Could not add the complete speaker pair. Refresh the role board.';
  end if;
  return slot;
end;
$$;
revoke all on function public.add_meeting_speaker_pair(bigint) from public,anon;
grant execute on function public.add_meeting_speaker_pair(bigint) to authenticated;

create function public.remove_meeting_speaker_pair(p_meeting_id bigint,p_speaker_number integer,p_expected_assignments jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  cid text := public.current_club_id();
  actor text := lower(auth.jwt()->>'email');
  actual jsonb;
begin
  if auth.uid() is null or not exists(select 1 from public.clubs c where c.id=cid and c.status='approved'
    and (lower(c.president_email)=actor or exists(select 1 from public.excom_appointments a
      where a.club_id=cid and lower(a.email)=actor and a.role in ('VPE','Ass. VPE')))) then
    raise exception 'Only your club VPE or President can change speaker pairs.';
  end if;
  if p_speaker_number is null or p_speaker_number<1 or p_expected_assignments is null
    or jsonb_typeof(p_expected_assignments)<>'object' then raise exception 'Review the speaker pair before removing it.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('meeting_role_pairs:'||p_meeting_id,0));
  perform 1 from public.meetings where id=p_meeting_id and club_id=cid and not cancelled and not finalized for share;
  if not found then raise exception 'This meeting is unavailable or finalized. Refresh the role board.'; end if;
  perform id from public.meeting_role_assignments where meeting_id=p_meeting_id and club_id=cid
    and role_id in ('speaker-'||p_speaker_number,'evaluator-'||p_speaker_number) order by role_id for update;
  select coalesce(jsonb_object_agg(role_id,jsonb_build_object('status',status,'name',nullif(taken_by_name,''),'email',nullif(taken_by_email,''))),'{}'::jsonb)
    into actual from public.meeting_role_assignments where meeting_id=p_meeting_id and club_id=cid
      and role_id in ('speaker-'||p_speaker_number,'evaluator-'||p_speaker_number);
  if actual is distinct from p_expected_assignments then
    raise exception 'Assignments changed. Refresh and review both role players before removing this pair.';
  end if;
  if not (actual ? ('speaker-'||p_speaker_number)) then raise exception 'This speaker is no longer on the role board.'; end if;
  delete from public.meeting_role_assignments where meeting_id=p_meeting_id and club_id=cid
    and role_id in ('speaker-'||p_speaker_number,'evaluator-'||p_speaker_number);
end;
$$;
revoke all on function public.remove_meeting_speaker_pair(bigint,integer,jsonb) from public,anon;
grant execute on function public.remove_meeting_speaker_pair(bigint,integer,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
