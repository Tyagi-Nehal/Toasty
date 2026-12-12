-- Run as owner after the introduction migration. Real confirmed Auth identities
-- are used only inside disposable meetings; all profile/fixture writes roll back.
begin;
do $$
declare cid text:='__intro_test_'||gen_random_uuid(); actor uuid; other_user uuid; other_email text; president text;
 mid bigint; hidden bigint; speaker_id bigint; host text; expected integer; actual integer;
begin
 select id into strict actor from auth.users where lower(email)='faizaannasir06@gmail.com' and email_confirmed_at is not null;
 select id,lower(email) into strict other_user,other_email from auth.users where id<>actor and email_confirmed_at is not null order by created_at limit 1;
 select email into strict president from public.president_verifications where status='approved' limit 1;
 insert into public.clubs(id,name,president_email,status,meeting_day,meeting_time,timezone)
 values(cid,'Introduction fixture',president,'approved','Thursday','17:00','UTC');
 insert into public.meetings(club_id,label,meeting_date) values(cid,'Intro fixture',current_date+7) returning id into mid;
 insert into public.meetings(club_id,label,meeting_date) values(cid,'Hidden intro fixture',current_date+14) returning id into hidden;
 insert into public.meeting_guests(meeting_id,club_id,designation,name,email)
 values(mid,cid,'Guest','Actor','faizaannasir06@gmail.com'),(mid,cid,'DTM','Target',other_email);
 insert into public.meeting_role_assignments(meeting_id,club_id,role_id,status,taken_by_name,taken_by_email)
 select mid,cid,role,'auto','Target',other_email from unnest(array['saa','po','tmod','ge','evaluator-1','speaker-1','ttm','timer','ah-counter','grammarian','listener']) role;
 select id into strict speaker_id from public.meeting_role_assignments where meeting_id=mid and role_id='speaker-1';
 insert into public.member_introductions(user_id,introduction) values(other_user,'Fixture introduction') on conflict(user_id) do update set introduction=excluded.introduction;
 insert into public.meeting_speech_titles(assignment_id,speaker_email,title) values(speaker_id,other_email,'Fixture speech title');
 insert into public.meeting_speeches(assignment_id,club_id,speaker_email,guest_path_name,level,project_number)
 values(speaker_id,cid,other_email,'Dynamic Leadership',2,3);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'email','faizaannasir06@gmail.com','role','authenticated')::text,true);
 set local role authenticated;
 perform public.save_my_introduction('Self fixture introduction');
 if public.get_my_introduction()<>'Self fixture introduction' then raise exception 'FAIL: own introduction save';end if;
 begin perform 1 from public.member_introductions;raise exception using errcode='ZX999',message='FAIL: direct profile read';exception when insufficient_privilege then null;end;
 reset role;
 foreach host in array array['saa','po','tmod','ge','evaluator-1','unrelated'] loop
  update public.meeting_role_assignments set taken_by_email=other_email where meeting_id=mid;
  update public.meeting_role_assignments set taken_by_email='faizaannasir06@gmail.com' where meeting_id=mid and role_id=host;
  set local role authenticated;
  expected:=case host when 'saa' then 1 when 'po' then 1 when 'tmod' then 4 when 'ge' then 4 when 'evaluator-1' then 1 else 0 end;
  select count(*) into actual from public.get_meeting_role_briefing(mid);
  if actual<>expected then raise exception 'FAIL: host matrix for %',host;end if;
  if exists(select 1 from public.get_meeting_role_briefing(hidden)) then raise exception 'FAIL: hidden meeting briefing';end if;
  if host='tmod' and not exists(select 1 from public.get_meeting_role_briefing(mid) where role_id='speaker-1' and speech_title='Fixture speech title' and path_name is null and level is null and project_number is null) then raise exception 'FAIL: TMOD title-only access';end if;
  if host='evaluator-1' and not exists(select 1 from public.get_meeting_role_briefing(mid) where speech_title='Fixture speech title' and path_name='Dynamic Leadership' and level=2 and project_number=3 and introduction is null) then raise exception 'FAIL: paired evaluator access';end if;
  if host='unrelated' then
   begin perform public.save_meeting_speech_title(mid,'speaker-1','Forbidden');raise exception using errcode='ZX999',message='FAIL: unrelated title write';
   exception when raise_exception then if sqlerrm not like 'Only the assigned speaker%' then raise;end if;end;
  end if;
  reset role;
 end loop;
 update public.meeting_role_assignments set taken_by_email='faizaannasir06@gmail.com' where meeting_id=mid and role_id='speaker-1';
 set local role authenticated;
 perform public.save_meeting_speech_title(mid,'speaker-1','Actor speech title');
 if not exists(select 1 from public.get_meeting_role_briefing(mid) where speech_title='Actor speech title') then raise exception 'FAIL: own speaker title';end if;
 reset role;
 update public.meeting_guests set revoked_at=now() where meeting_id=mid and email='faizaannasir06@gmail.com';
 set local role authenticated;
 if exists(select 1 from public.get_meeting_role_briefing(mid)) then raise exception 'FAIL: revoked invitation briefing';end if;
 reset role;set local role anon;
 begin perform public.get_my_introduction();raise exception using errcode='ZX999',message='FAIL: anonymous profile access';exception when insufficient_privilege then null;end;
end;$$;
reset role;
select 'PASS: self introductions, host matrix, TMOD title-only, evaluator projects, speaker title ownership, hidden/revoked/anonymous denials' result;
rollback;
