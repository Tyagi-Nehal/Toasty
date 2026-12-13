begin;
set local lock_timeout = '5s';

-- An invitation can receive a notice before its guest has an Auth account.
-- A recipient who is both a member and an invitee still receives one copy.
alter table public.agenda_notifications
  add column guest_invitation_id bigint references public.meeting_guests(id) on delete cascade,
  alter column recipient_id drop not null,
  add constraint agenda_notification_has_recipient
    check (recipient_id is not null or guest_invitation_id is not null);

create index agenda_notifications_invitation_idx
  on public.agenda_notifications(guest_invitation_id) where guest_invitation_id is not null;

create function toasty_private.is_agenda_notice_invitee(p_invitation_id bigint, p_meeting_id bigint)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.meeting_guests g
    join auth.users u on u.id = (select auth.uid())
      and lower(u.email) = g.email and u.email_confirmed_at is not null
    join public.meetings m on m.id = g.meeting_id and m.club_id = g.club_id
    join public.clubs c on c.id = g.club_id and c.status = 'approved'
    where g.id = p_invitation_id and g.meeting_id = p_meeting_id and g.revoked_at is null
  );
$$;
revoke all on function toasty_private.is_agenda_notice_invitee(bigint,bigint) from public, anon;
grant execute on function toasty_private.is_agenda_notice_invitee(bigint,bigint) to authenticated;

create policy "Invited recipients can access their meeting agenda notices"
  on public.agenda_notifications for all to authenticated
  using (
    guest_invitation_id is not null
    and toasty_private.is_agenda_notice_invitee(guest_invitation_id, meeting_id)
  );

-- Keep the existing change detection and publish checks, replacing only the
-- delivery query so approved members and active meeting guests share a notice.
do $migration$
declare
  definition text := pg_get_functiondef('toasty_private.notify_sent_agenda()'::regprocedure);
  previous constant text := $old$
  insert into public.agenda_notifications(meeting_id, club_id, recipient_id, message)
  select new.meeting_id, new.club_id, u.id, notice
  from auth.users u
  join (
    select lower(s.email) as email from public.member_signups s
      where s.club_id = new.club_id and s.status = 'approved'
    union
    select lower(e.email) from public.excom_appointments e where e.club_id = new.club_id
    union
    select lower(c.president_email) from public.clubs c where c.id = new.club_id
  ) as recipients on recipients.email = lower(u.email)
  where u.email_confirmed_at is not null;
$old$;
  replacement constant text := $new$
  insert into public.agenda_notifications(meeting_id, club_id, recipient_id, guest_invitation_id, message)
  with members(email) as (
    select lower(s.email) from public.member_signups s
      where s.club_id = new.club_id and s.status = 'approved'
    union
    select lower(e.email) from public.excom_appointments e where e.club_id = new.club_id
    union
    select lower(c.president_email) from public.clubs c where c.id = new.club_id
  ),
  guests as (
    select g.id, g.email from public.meeting_guests g
    where g.meeting_id = new.meeting_id and g.club_id = new.club_id and g.revoked_at is null
  )
  select new.meeting_id, new.club_id, u.id, g.id, notice
  from members m
  full join guests g on g.email = m.email
  left join auth.users u on lower(u.email) = m.email and u.email_confirmed_at is not null
  where u.id is not null or g.id is not null;
$new$;
begin
  if position(previous in definition) = 0 then
    raise exception 'Expected the live agenda delivery query before adding guest notifications';
  end if;
  execute replace(definition, previous, replacement);
end;
$migration$;

notify pgrst, 'reload schema';
commit;
