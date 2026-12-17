begin;
set local lock_timeout = '5s';

alter table public.agenda_notifications
  add column kind text not null default 'agenda_updated'
  check (kind in ('agenda_updated', 'evaluation_submitted'));

create policy "Completed evaluation notices belong to their original speaker"
on public.agenda_notifications as restrictive for all to authenticated
using (kind <> 'evaluation_submitted' or recipient_id = (select auth.uid()));

create function toasty_private.notify_completed_evaluation()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  parts text[];
begin
  if tg_op = 'UPDATE' and new.version is not distinct from old.version then
    return new;
  end if;

  -- Storage authorizes the upload before its internal metadata transaction.
  -- Use Storage's recorded owner and recheck the pair in that transaction.
  parts := regexp_match(new.name, '^completed/([1-9][0-9]{0,18})/(speaker-[1-9][0-9]*)/([1-9][0-9]{0,18})/([a-f0-9-]{36})/([a-f0-9-]{36})[.]pdf$');
  if parts is null or new.owner_id is distinct from parts[5] then
    return new;
  end if;

  insert into public.agenda_notifications
    (meeting_id, club_id, recipient_id, guest_invitation_id, kind, message)
  select m.id, m.club_id, speaker.id, guest.id, 'evaluation_submitted',
    case when tg_op = 'INSERT' then 'Your evaluator submitted your completed evaluation for '
      else 'Your evaluator replaced your completed evaluation for ' end || m.label || '.'
  from public.meetings m
  join public.clubs c on c.id = m.club_id and c.status = 'approved'
  join public.meeting_role_assignments speech on speech.meeting_id = m.id
    and speech.club_id = m.club_id and speech.role_id = parts[2]
    and speech.id::text = parts[3] and speech.status in ('taken', 'auto')
  join public.meeting_role_assignments evaluation on evaluation.meeting_id = m.id
    and evaluation.club_id = m.club_id and evaluation.role_id = 'evaluator-' || split_part(parts[2], '-', 2)
    and evaluation.status in ('taken', 'auto')
  join auth.users speaker on speaker.id::text = parts[4] and speaker.email_confirmed_at is not null
    and lower(speaker.email) = lower(speech.taken_by_email)
  join auth.users evaluator on evaluator.id::text = parts[5] and evaluator.email_confirmed_at is not null
    and lower(evaluator.email) = lower(evaluation.taken_by_email)
  left join public.meeting_guests guest on guest.meeting_id = m.id and guest.club_id = m.club_id
    and guest.email = lower(speaker.email) and guest.revoked_at is null
  where m.id = case when parts[1]::numeric <= 9223372036854775807 then parts[1]::bigint end
    and not m.cancelled
    and toasty_private.has_evaluation_meeting_access(m.id, m.club_id, lower(speaker.email))
    and toasty_private.has_evaluation_meeting_access(m.id, m.club_id, lower(evaluator.email));

  return new;
end;
$$;

revoke all on function toasty_private.notify_completed_evaluation() from public, anon, authenticated;

create trigger notify_completed_evaluation
after insert or update of version on storage.objects
for each row when (new.bucket_id = 'evaluation-forms' and new.name like 'completed/%')
execute function toasty_private.notify_completed_evaluation();

-- NULL means the member has never saved; an empty saved introduction is valid.
create or replace function public.get_my_introduction()
returns text language sql stable security definer set search_path = ''
as $$
  select introduction from public.member_introductions where user_id = (select auth.uid());
$$;

notify pgrst, 'reload schema';
commit;
