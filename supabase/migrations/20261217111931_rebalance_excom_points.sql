begin;
set local lock_timeout = '5s';

-- New categories preserve the historical ledger and make retries idempotent.
create unique index excom_meeting_duty_award_once on public.excom_points (club_id, meeting_id, category)
  where category in ('roles_finalized_on_time', 'saa_meeting_service');
create unique index excom_meeting_subject_award_once on public.excom_points (club_id, meeting_id, category, subject_email)
  where category in ('manual_role_assignment', 'guest_registered', 'meeting_photo_upload');
create unique index excom_new_member_award_once on public.excom_points (club_id, subject_email)
  where category = 'new_member_secured';

-- Keep live agenda notifications for members and invited guests. Existing
-- publication metadata is retained for historical notices.
do $$
declare
  source text := pg_get_functiondef('toasty_private.notify_sent_agenda()'::regprocedure);
begin
  if position('if tg_op = ''UPDATE'' and old.sent_at is not null then' in source) = 0 then
    raise exception 'Expected the published-agenda notification check';
  end if;
  execute replace(source, 'if tg_op = ''UPDATE'' and old.sent_at is not null then', 'if tg_op = ''UPDATE'' then');
end;
$$;

-- The club SAA manages meeting ballots; the President and club test-admin
-- retain their existing authority. VPE has the same read access as members.
drop policy "polls saa or president write" on public.polls;
create policy "polls saa or president write" on public.polls
for all to authenticated
using (
  club_id = (select public.current_club_id())
  and exists (
    select 1 from public.clubs club
    where club.id = polls.club_id and club.status = 'approved'
      and (lower(club.president_email) = (select lower(auth.jwt()->>'email'))
        or exists (select 1 from public.excom_appointments officer
          where officer.club_id = club.id and officer.role = 'SAA'
            and lower(officer.email) = (select lower(auth.jwt()->>'email'))))
  )
);

commit;
