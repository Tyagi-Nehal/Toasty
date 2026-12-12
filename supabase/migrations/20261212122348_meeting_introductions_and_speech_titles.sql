begin;
-- Self-owned profile text is private. Only guarded self/meeting RPCs expose it.
create table public.member_introductions(
 user_id uuid primary key references auth.users(id) on delete cascade,
 introduction text not null default '' check(length(introduction)<=2000),
 updated_at timestamptz not null default clock_timestamp()
);
alter table public.member_introductions enable row level security;
revoke all on public.member_introductions from public,anon,authenticated;
grant all on public.member_introductions to service_role;
create function public.get_my_introduction() returns text language sql stable security definer set search_path='' as $$
 select coalesce((select introduction from public.member_introductions where user_id=auth.uid()),'');
$$;
create function public.save_my_introduction(p_introduction text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) then raise exception 'Sign in with a confirmed account.'; end if;
 if p_introduction is null or length(trim(p_introduction))>2000 then raise exception 'Keep your introduction within 2000 characters.'; end if;
 insert into public.member_introductions(user_id,introduction) values(auth.uid(),trim(p_introduction))
 on conflict(user_id) do update set introduction=excluded.introduction,updated_at=clock_timestamp();
end;
$$;
-- Titles do not require an enrolled pathway; a speaker can add a title first.
create table public.meeting_speech_titles(
 assignment_id bigint primary key references public.meeting_role_assignments(id) on delete cascade,
 speaker_email text not null,
 title text not null check(length(trim(title)) between 1 and 200),
 updated_at timestamptz not null default clock_timestamp()
);
alter table public.meeting_speech_titles enable row level security;
revoke all on public.meeting_speech_titles from public,anon,authenticated;
grant all on public.meeting_speech_titles to service_role;
create function public.save_meeting_speech_title(p_meeting_id bigint,p_role_id text,p_title text)
returns void language plpgsql security definer set search_path='' as $$
declare actor text; assignment public.meeting_role_assignments%rowtype;
begin
 select lower(email) into actor from auth.users where id=auth.uid() and email_confirmed_at is not null;
 if actor is null then raise exception 'Sign in with a confirmed account.'; end if;
 if p_title is null or length(trim(p_title)) not between 1 and 200 or p_role_id is null or p_role_id !~ '^speaker-[1-9][0-9]*$' then raise exception 'Enter a speech title within 200 characters.'; end if;
 perform 1 from public.meetings m join public.clubs c on c.id=m.club_id and c.status='approved'
 where m.id=p_meeting_id and not m.cancelled and (m.club_id=public.current_club_id() or toasty_private.is_invited_meeting(m.id)) for share of m;
 if not found then raise exception 'This meeting is unavailable.'; end if;
 select * into assignment from public.meeting_role_assignments where meeting_id=p_meeting_id and role_id=p_role_id for share;
 if not found or assignment.status not in ('taken','auto') or lower(assignment.taken_by_email) is distinct from actor then raise exception 'Only the assigned speaker can save the speech title.'; end if;
 insert into public.meeting_speech_titles(assignment_id,speaker_email,title) values(assignment.id,actor,trim(p_title))
 on conflict(assignment_id) do update set speaker_email=excluded.speaker_email,title=excluded.title,updated_at=clock_timestamp();
end;
$$;
create function public.get_meeting_role_briefing(p_meeting_id bigint)
returns table(role_id text,name text,introduction text,speech_title text,path_name text,level integer,project_number integer)
language sql stable security definer set search_path='' as $$
 with identity as (select lower(email) actor from auth.users where id=auth.uid() and email_confirmed_at is not null),
 meeting as(select m.* from public.meetings m join public.clubs c on c.id=m.club_id and c.status='approved'
   where m.id=p_meeting_id and not m.cancelled and (m.club_id=public.current_club_id() or toasty_private.is_invited_meeting(m.id))),
 mine as(select a.role_id from public.meeting_role_assignments a join meeting m on m.id=a.meeting_id and m.club_id=a.club_id
   join identity i on lower(a.taken_by_email)=i.actor where a.status in ('taken','auto')),
 targets as(select a.*, exists(select 1 from mine where
   (mine.role_id='saa' and a.role_id='po') or (mine.role_id='po' and a.role_id='tmod') or
   (mine.role_id='tmod' and (a.role_id in ('ge','ttm') or a.role_id ~ '^(speaker|evaluator)-[1-9][0-9]*$')) or
   (mine.role_id='ge' and a.role_id in ('timer','ah-counter','grammarian','listener'))) show_intro,
   exists(select 1 from mine where mine.role_id=replace(a.role_id,'speaker-','evaluator-')) paired_evaluator,
   exists(select 1 from mine where mine.role_id='tmod') is_tmod,
   exists(select 1 from identity where actor=lower(a.taken_by_email)) is_self
   from public.meeting_role_assignments a join meeting m on m.id=a.meeting_id and m.club_id=a.club_id)
 select a.role_id,a.taken_by_name,
   case when a.show_intro then coalesce(profile.introduction,'') else null end,
   case when a.role_id ~ '^speaker-[1-9][0-9]*$' and (a.paired_evaluator or a.is_tmod or a.is_self) then title.title else null end,
   case when a.paired_evaluator or a.is_self then speech.path_name else null end,
   case when a.paired_evaluator or a.is_self then speech.level else null end,
   case when a.paired_evaluator or a.is_self then speech.project_number else null end
 from targets a
 left join auth.users person on lower(person.email)=lower(a.taken_by_email) and person.email_confirmed_at is not null
 left join public.member_introductions profile on profile.user_id=person.id
 left join public.meeting_speech_titles title on title.assignment_id=a.id and title.speaker_email=lower(a.taken_by_email)
 left join public.get_meeting_speeches(p_meeting_id) speech on speech.role_id=a.role_id
 where a.status in ('taken','auto') and (a.show_intro or (a.role_id ~ '^speaker-[1-9][0-9]*$' and (a.paired_evaluator or a.is_tmod or a.is_self)))
 order by a.role_id;
$$;
revoke all on function public.get_my_introduction() from public,anon;
revoke all on function public.save_my_introduction(text) from public,anon;
revoke all on function public.save_meeting_speech_title(bigint,text,text) from public,anon;
revoke all on function public.get_meeting_role_briefing(bigint) from public,anon;
grant execute on function public.get_my_introduction(),public.save_my_introduction(text),public.save_meeting_speech_title(bigint,text,text),public.get_meeting_role_briefing(bigint) to authenticated;
notify pgrst,'reload schema';
commit;
