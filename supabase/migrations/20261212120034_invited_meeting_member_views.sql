begin;
-- Read-only member-style tabs for guests. Existing write policies and club
-- membership resolution are untouched; every row must belong to its meeting.
create policy "invited minutes read" on public.moms for select to authenticated
 using(toasty_private.is_invited_meeting(meeting_id) and exists(
   select 1 from public.meetings m where m.id=moms.meeting_id and m.club_id=moms.club_id));
create policy "invited attendance read" on public.attendance for select to authenticated
 using(toasty_private.is_invited_meeting(meeting_id) and exists(
   select 1 from public.meetings m where m.id=attendance.meeting_id and m.club_id=attendance.club_id));
create policy "invited meeting photos read" on public.meeting_photos for select to authenticated
 using(toasty_private.is_invited_meeting(meeting_id) and exists(
   select 1 from public.meetings m where m.id=meeting_photos.meeting_id and m.club_id=meeting_photos.club_id));
notify pgrst,'reload schema';
commit;
