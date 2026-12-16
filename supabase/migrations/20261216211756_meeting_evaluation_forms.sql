begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evaluation-forms', 'evaluation-forms', false, 6291456, array['application/pdf']);

-- Each object belongs to a specific speaker, meeting and numbered speech slot.
-- Reassignment leaves the previous file inaccessible instead of handing it to
-- the replacement speaker or presenting it as the replacement's evaluation.
create function toasty_private.can_access_evaluation_form(object_name text, write_access boolean)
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
      and not exists (
        select 1 from public.meeting_guests guest
        where guest.meeting_id = m.id and guest.club_id = m.club_id
          and guest.email = lower(uploader.email) and guest.revoked_at is not null
      )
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

revoke all on function toasty_private.can_access_evaluation_form(text, boolean) from public, anon;
grant execute on function toasty_private.can_access_evaluation_form(text, boolean) to authenticated;

create policy "Speaker and paired evaluator read evaluation forms"
on storage.objects for select to authenticated
using (bucket_id = 'evaluation-forms' and toasty_private.can_access_evaluation_form(name, false));

create policy "Assigned speaker uploads evaluation form"
on storage.objects for insert to authenticated
with check (bucket_id = 'evaluation-forms' and toasty_private.can_access_evaluation_form(name, true));

create policy "Assigned speaker replaces evaluation form"
on storage.objects for update to authenticated
using (bucket_id = 'evaluation-forms' and toasty_private.can_access_evaluation_form(name, true))
with check (bucket_id = 'evaluation-forms' and toasty_private.can_access_evaluation_form(name, true));

commit;
