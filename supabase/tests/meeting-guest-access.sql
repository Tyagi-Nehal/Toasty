-- Owner-run production verification. Uses the requested confirmed admin's real
-- Auth UID in disposable foreign clubs; never creates Auth users or changes
-- real memberships, invitations, role assignments, agendas, or permissions.
begin;
do $$
declare cid text:='__meeting_guest_test_'||gen_random_uuid(); other_cid text:=cid||'_other';
  actor text:='faizaannasir06@gmail.com'; actor_id uuid; president text;
  invited bigint; hidden bigint; foreign_meeting bigint; n integer; config public.club_configurations%rowtype;
begin
  select id into strict actor_id from auth.users where lower(email)=actor and email_confirmed_at is not null;
  select email into strict president from public.president_verifications where status='approved' limit 1;
  insert into public.clubs(id,name,president_email,status,meeting_day,meeting_time,timezone) values
    (cid,'Meeting guest fixture',president,'approved','Thursday','17:00','UTC'),
    (other_cid,'Other guest fixture',president,'approved','Thursday','17:00','UTC');
  insert into public.excom_appointments(role,name,email,appointed_by_email,club_id)
    values('VPE','Fixture VPE','meeting-fixture-vpe@example.invalid',president,cid);
  insert into public.member_signups(name,email,status,club_id) values('Fixture Member','meeting-fixture-member@example.invalid','approved',cid);
  insert into public.members(name,email,club_id,is_active,membership_end)
    values('Fixture Member','meeting-fixture-member@example.invalid',cid,true,current_date+365);
  insert into public.club_configurations(club_id,booking_meeting_count,regular_meeting_day,regular_meeting_time)
    values(cid,2,'Thursday','17:00'),(other_cid,1,'Thursday','17:00');
  insert into public.meetings(club_id,label,meeting_date) values(cid,'Meeting 38',current_date+7) returning id into invited;
  insert into public.meetings(club_id,label,meeting_date) values(cid,'Meeting 42',current_date+14) returning id into hidden;
  insert into public.meetings(club_id,label,meeting_date) values(other_cid,'Other hidden meeting',current_date+7) returning id into foreign_meeting;
  insert into public.meeting_role_assignments(meeting_id,club_id,role_id,status,taken_by_name,taken_by_email) values
    (invited,cid,'saa','auto','Confirmed invitee',actor),(invited,cid,'speaker-1','auto','Confirmed invitee',actor),
    (hidden,cid,'saa','open',null,null),(foreign_meeting,other_cid,'saa','open',null,null);
  insert into public.agendas(meeting_id,club_id) values(invited,cid),(hidden,cid),(foreign_meeting,other_cid);
  insert into public.moms(meeting_id,club_id,content) values(invited,cid,'{}'),(hidden,cid,'{}');
  insert into public.attendance(meeting_id,club_id,member_name,member_email,present)
    values(invited,cid,'Fixture','fixture@example.invalid',true),(hidden,cid,'Fixture','fixture@example.invalid',true);
  insert into public.meeting_photos(meeting_id,club_id,photos) values(invited,cid,'[]'),(hidden,cid,'[]');
  insert into public.meeting_guests(meeting_id,club_id,designation,name,email) values(invited,cid,'TM','Confirmed invitee',actor);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor_id,'email',actor,'role','authenticated')::text,true);
  set local role authenticated;
  if public.current_club_id()=cid or not toasty_private.is_invited_meeting(invited) then raise exception 'FAIL: guest access or membership isolation'; end if;
  if (select count(*) from public.meetings where id in(invited,hidden,foreign_meeting))<>1 then raise exception 'FAIL: meeting RLS'; end if;
  if (select count(*) from public.agendas where meeting_id in(invited,hidden,foreign_meeting))<>1 then raise exception 'FAIL: agenda RLS'; end if;
  if exists(select 1 from public.meeting_role_assignments where meeting_id in(hidden,foreign_meeting)) then raise exception 'FAIL: role board RLS'; end if;
  if exists(select 1 from public.club_configurations where club_id in(cid,other_cid)) then raise exception 'FAIL: club-wide configuration leak'; end if;
  if (select count(*) from public.moms where club_id=cid)<>1 or (select count(*) from public.attendance where club_id=cid)<>1
    or (select count(*) from public.meeting_photos where club_id=cid)<>1 then raise exception 'FAIL: invited member tab RLS'; end if;
  update public.moms set content='{}' where club_id=cid; get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL: guest minutes write'; end if;
  update public.attendance set present=false where club_id=cid; get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL: guest attendance write'; end if;
  update public.meeting_photos set photos='[]' where club_id=cid; get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL: guest photos write'; end if;
  if not exists(select 1 from public.get_meeting_guest_role_names(invited) where designation='TM' and name='Confirmed invitee') then raise exception 'FAIL: guest agenda name mapping'; end if;
  update public.meeting_role_assignments set taken_by_email=actor where meeting_id=invited;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL: guest role assignment write'; end if;
  begin
    insert into public.meeting_guests(meeting_id,club_id,designation,name,email) values(hidden,cid,'Guest','Self invitation',actor);
    raise exception using errcode='ZX999',message='FAIL: self invitation allowed';
  exception when insufficient_privilege then null; end;
  perform public.save_saa_agenda_details(invited,'Online','https://example.invalid/fixture','');
  perform public.save_guest_meeting_speech(invited,'speaker-1','Dynamic Leadership',2,3);
  if not exists(select 1 from public.get_meeting_speeches(invited) where level=2 and project_number=3) then raise exception 'FAIL: guest speech details'; end if;
  begin
    perform public.save_saa_agenda_details(hidden,'Online','https://example.invalid/forbidden','');
    raise exception using errcode='ZX999',message='FAIL: hidden meeting edit';
  exception when raise_exception then if sqlerrm not like 'This meeting is unavailable%' then raise; end if; end;
  reset role;
  update public.meeting_guests set revoked_at=now() where meeting_id=invited;
  set local role authenticated;
  if exists(select 1 from public.meetings where id=invited) or exists(select 1 from public.get_meeting_speeches(invited)) then raise exception 'FAIL: immediate revocation'; end if;
  reset role;
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000099","email":"meeting-fixture-vpe@example.invalid","role":"authenticated"}',true);
  set local role authenticated;
  update public.meetings set label='Meeting 38' where id=invited;
  if (select label from public.meetings where id=hidden)<>'Meeting 39' then raise exception 'FAIL: chronological numbering'; end if;
  select * into config from public.save_club_configurations(3,'Thursday','17:00',9);
  if config.default_speaker_count<>9 then raise exception 'FAIL: speaker cap remains'; end if;
  if not exists(select 1 from public.meeting_role_assignments where club_id=cid and role_id='speaker-9')
    or not exists(select 1 from public.meeting_role_assignments where club_id=cid and role_id='evaluator-9') then raise exception 'FAIL: paired roles'; end if;
  reset role;
  perform set_config('request.jwt.claims','{}',true);
  set local role anon;
  begin
    perform public.get_my_meeting_invitations();
    raise exception using errcode='ZX999',message='FAIL: anonymous invitation access';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;
select 'PASS: live invitation RLS, no guest booking/self-invites, assigned SAA/speech saves, immediate revocation, sequential numbering, and 9 speaker/evaluator pairs' result;
rollback;
