begin;
set local lock_timeout = '5s';

create table public.agenda_notifications (
  id bigint generated always as identity primary key,
  meeting_id bigint not null references public.meetings(id) on delete cascade,
  club_id text not null,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  message text not null,
  read boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);

create index agenda_notifications_recipient_inbox_idx
  on public.agenda_notifications(recipient_id, club_id, id desc);
create index agenda_notifications_meeting_idx on public.agenda_notifications(meeting_id);

alter table public.agenda_notifications enable row level security;
revoke all on public.agenda_notifications from public, anon, authenticated;
grant select, update(read) on public.agenda_notifications to authenticated;

create policy "Recipients can access their club agenda notices"
  on public.agenda_notifications for all to authenticated
  using (
    recipient_id = (select auth.uid())
    and club_id = (select public.current_club_id())
    and exists (
      select 1 from public.clubs c
      where c.id = agenda_notifications.club_id and c.status = 'approved'
        and (
          lower(c.president_email) = (select lower(auth.jwt()->>'email'))
          or exists (
            select 1 from public.member_signups s
            where s.club_id = c.id and s.status = 'approved'
              and lower(s.email) = (select lower(auth.jwt()->>'email'))
          )
          or exists (
            select 1 from public.excom_appointments e
            where e.club_id = c.id and lower(e.email) = (select lower(auth.jwt()->>'email'))
          )
        )
    )
  );

create function toasty_private.notify_sent_agenda()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  changed text;
  notice text;
  meeting_title text;
  sent_again boolean;
begin
  if tg_when = 'BEFORE' then
    -- Generate, Reset, and an older editor draft can save a null or stale
    -- sent marker. Once published, the agenda stays published.
    if old.sent_at is not null and (new.sent_at > old.sent_at) is not true then
      new.sent_at := old.sent_at;
      new.sent_snapshot := old.sent_snapshot;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' and old.sent_at is not null then
    sent_again := new.sent_at > old.sent_at;
    select string_agg(
      case
        when previous is null then format('%s added: %s', label, current_value)
        when current_value is null then format('%s removed (was: %s)', label, previous)
        else format('%s changed from “%s” to “%s”', label, previous, current_value)
      end, E'\n' order by position)
    into changed
    from (
      select position, label, nullif(btrim(previous), '') as previous,
        nullif(btrim(current_value), '') as current_value
      from (values
        (1, 'Theme', old.theme, new.theme),
        (2, 'Word of the Day', old.word_of_day, new.word_of_day),
        (3, 'Word of the Day meaning', old.meaning, new.meaning),
        (4, 'Meeting mode', old.meeting_mode, new.meeting_mode),
        (5, 'Meeting link', old.meeting_link, new.meeting_link),
        (6, 'Venue', old.venue, new.venue)
      ) as fields(position, label, previous, current_value)
    ) as details
    where previous is distinct from current_value;

    if changed is null and sent_again is not true then return new; end if;
  elsif new.sent_at is null then
    return new;
  end if;

  select concat_ws(' · ', nullif(m.label, ''), to_char(m.meeting_date, 'FMDay, FMDD Mon YYYY'))
    into meeting_title
  from public.meetings m
  join public.clubs c on c.id = m.club_id and c.status = 'approved'
  where m.id = new.meeting_id and m.club_id = new.club_id;
  if not found then return new; end if;

  notice := case when changed is null then format('Agenda sent for %s.', meeting_title)
    else format('Agenda updated for %s:', meeting_title) || E'\n' || changed end;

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

  return new;
end;
$$;

revoke all on function toasty_private.notify_sent_agenda() from public, anon, authenticated;
create trigger preserve_sent_agenda
before update on public.agendas
for each row execute function toasty_private.notify_sent_agenda();

-- AFTER avoids notifying from the insert attempt of an update-on-conflict.
create trigger notify_sent_agenda
after insert or update on public.agendas
for each row execute function toasty_private.notify_sent_agenda();

notify pgrst, 'reload schema';
commit;
