begin;

-- Revoking an invitation removes guest access. An independent membership
-- or officer appointment in the same approved club still grants access.
create function toasty_private.has_evaluation_meeting_access(
  p_meeting_id bigint, p_club_id text, p_email text
)
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (
    select 1 from public.meeting_guests g where g.meeting_id = p_meeting_id
      and g.club_id = p_club_id and g.email = p_email and g.revoked_at is null
  ) or exists (
    select 1 from public.member_signups s where s.club_id = p_club_id
      and lower(s.email) = p_email and s.status = 'approved'
  ) or exists (
    select 1 from public.excom_appointments a where a.club_id = p_club_id and lower(a.email) = p_email
  ) or exists (
    select 1 from public.clubs c where c.id = p_club_id
      and c.status = 'approved' and lower(c.president_email) = p_email
  );
$$;

revoke all on function toasty_private.has_evaluation_meeting_access(bigint, text, text)
  from public, anon, authenticated;

create or replace function toasty_private.can_access_evaluation_form(object_name text, write_access boolean)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  with path as (
    select regexp_match(object_name, '^([1-9][0-9]{0,18})/speaker-([1-9][0-9]*)/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})[.]pdf$') as parts
  )
  select exists (
    select 1
    from path
    join public.meetings m on m.id = case
      when path.parts[1]::numeric <= 9223372036854775807 then path.parts[1]::bigint end
    join public.clubs c on c.id = m.club_id and c.status = 'approved'
    join auth.users actor on actor.id = (select auth.uid()) and actor.email_confirmed_at is not null
    join auth.users uploader on uploader.id = path.parts[3]::uuid and uploader.email_confirmed_at is not null
    join public.meeting_role_assignments speaker
      on speaker.meeting_id = m.id and speaker.club_id = m.club_id
      and speaker.role_id = 'speaker-' || path.parts[2] and speaker.status in ('taken', 'auto')
      and lower(speaker.taken_by_email) = lower(uploader.email)
    where not m.cancelled
      and (m.club_id = (select public.current_club_id()) or toasty_private.is_invited_meeting(m.id))
      and toasty_private.has_evaluation_meeting_access(m.id, m.club_id, lower(actor.email))
      and toasty_private.has_evaluation_meeting_access(m.id, m.club_id, lower(uploader.email))
      and (
        actor.id = uploader.id
        or (not write_access and exists (
          select 1 from public.meeting_role_assignments evaluator
          where evaluator.meeting_id = m.id and evaluator.club_id = m.club_id
            and evaluator.role_id = 'evaluator-' || path.parts[2] and evaluator.status in ('taken', 'auto')
            and lower(evaluator.taken_by_email) = lower(actor.email)
        ))
      )
  );
$$;

create function toasty_private.completed_evaluation_path(
  p_meeting_id bigint, p_speaker_role text, p_write boolean
)
returns text
language sql stable security definer
set search_path = ''
as $$
  select 'completed/' || m.id || '/' || speaker.role_id || '/' || speaker.id
    || '/' || recipient.id || '/' || author.id || '.pdf'
  from public.meetings m
  join public.clubs c on c.id = m.club_id and c.status = 'approved'
  join public.meeting_role_assignments speaker on speaker.meeting_id = m.id
    and speaker.club_id = m.club_id and speaker.role_id = p_speaker_role
    and speaker.status in ('taken', 'auto')
  join public.meeting_role_assignments evaluator on evaluator.meeting_id = m.id
    and evaluator.club_id = m.club_id and evaluator.role_id = 'evaluator-' || split_part(p_speaker_role, '-', 2)
    and evaluator.status in ('taken', 'auto')
  join auth.users recipient on lower(recipient.email) = lower(speaker.taken_by_email)
    and recipient.email_confirmed_at is not null
  join auth.users author on lower(author.email) = lower(evaluator.taken_by_email)
    and author.email_confirmed_at is not null
  where m.id = p_meeting_id and not m.cancelled
    and p_speaker_role ~ '^speaker-[1-9][0-9]*$'
    and ((select auth.uid()) = author.id or (not p_write and (select auth.uid()) = recipient.id))
    and (m.club_id = (select public.current_club_id()) or toasty_private.is_invited_meeting(m.id))
    and toasty_private.has_evaluation_meeting_access(m.id, m.club_id, lower(recipient.email))
    and toasty_private.has_evaluation_meeting_access(m.id, m.club_id, lower(author.email));
$$;

-- Recompute the authorized key on every Storage operation. A caller cannot
-- substitute another speaker, evaluator, meeting, or reassigned role.
create function toasty_private.can_access_completed_evaluation(p_name text, p_write boolean)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case when p_name ~ '^completed/[1-9][0-9]{0,18}/speaker-[1-9][0-9]*/'
    then coalesce(p_name = toasty_private.completed_evaluation_path(
      case when split_part(p_name, '/', 2)::numeric <= 9223372036854775807
        then split_part(p_name, '/', 2)::bigint end,
      split_part(p_name, '/', 3), p_write
    ), false)
    else false end;
$$;

create policy "Assigned pair reads completed evaluations"
on storage.objects for select to authenticated
using (bucket_id = 'evaluation-forms' and toasty_private.can_access_completed_evaluation(name, false));

create policy "Assigned evaluator submits completed evaluation"
on storage.objects for insert to authenticated
with check (bucket_id = 'evaluation-forms' and toasty_private.can_access_completed_evaluation(name, true));

create policy "Assigned evaluator replaces completed evaluation"
on storage.objects for update to authenticated
using (bucket_id = 'evaluation-forms' and toasty_private.can_access_completed_evaluation(name, true))
with check (bucket_id = 'evaluation-forms' and toasty_private.can_access_completed_evaluation(name, true));

create function public.get_completed_evaluation_form(p_meeting_id bigint, p_role_id text)
returns table (object_path text, uploaded boolean)
language sql stable security definer
set search_path = ''
as $$
  select form.path, exists (
    select 1 from storage.objects o where o.bucket_id = 'evaluation-forms' and o.name = form.path
  )
  from toasty_private.completed_evaluation_path(
    p_meeting_id, 'speaker-' || split_part(p_role_id, '-', 2), p_role_id like 'evaluator-%'
  ) as form(path)
  where p_role_id ~ '^(speaker|evaluator)-[1-9][0-9]*$' and form.path is not null;
$$;

create function public.get_my_pathway_evaluation_forms(p_enrollment_id uuid)
returns table (object_path text, role_id text, level integer, project_number numeric,
  speech_title text, meeting_label text, meeting_date date)
language sql stable security definer
set search_path = ''
as $$
  select form.path, speaker.role_id, speech.level, speech.project_number,
    title.title, meeting.label, meeting.meeting_date
  from public.pathway_enrollments enrollment
  join public.members member on member.id = enrollment.member_id and member.club_id = enrollment.club_id
  join auth.users actor on actor.id = (select auth.uid()) and actor.email_confirmed_at is not null
    and lower(actor.email) = lower(member.email)
  join public.meeting_speeches speech on speech.enrollment_id = enrollment.id
    and speech.club_id = enrollment.club_id and speech.speaker_email = lower(actor.email)
  join public.meeting_role_assignments speaker on speaker.id = speech.assignment_id
    and speaker.club_id = enrollment.club_id and lower(speaker.taken_by_email) = lower(actor.email)
  join public.meetings meeting on meeting.id = speaker.meeting_id and meeting.club_id = enrollment.club_id
  left join public.meeting_speech_titles title on title.assignment_id = speaker.id
    and title.speaker_email = speech.speaker_email
  cross join lateral toasty_private.completed_evaluation_path(meeting.id, speaker.role_id, false) as form(path)
  join storage.objects o on o.bucket_id = 'evaluation-forms' and o.name = form.path
  where enrollment.id = p_enrollment_id and enrollment.club_id = (select public.current_club_id())
  order by speech.level, meeting.meeting_date desc, speaker.id;
$$;

revoke all on function toasty_private.completed_evaluation_path(bigint, text, boolean),
  toasty_private.can_access_completed_evaluation(text, boolean),
  public.get_completed_evaluation_form(bigint, text),
  public.get_my_pathway_evaluation_forms(uuid) from public, anon, authenticated;
grant execute on function toasty_private.can_access_completed_evaluation(text, boolean),
  public.get_completed_evaluation_form(bigint, text),
  public.get_my_pathway_evaluation_forms(uuid) to authenticated;

commit;
