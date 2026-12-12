-- Applied to Toasty on 2026-12-08. Safe to repeat; no application data changes.
begin;

alter policy "presidents anon insert" on public.president_verifications
  with check (status = 'pending');
alter policy "clubs anon insert" on public.clubs
  with check (status = 'pending');

-- Both existing-object access and new-object checks require an officer
-- in the selected club, and the object's path must belong to that club.
alter policy "club-photos vppr or president write" on storage.objects
  using (
    bucket_id = 'club-photos'
    and (storage.foldername(name))[1] = (select public.current_club_id())
    and (
      exists (select 1 from public.excom_appointments a
        where a.club_id = (select public.current_club_id())
          and lower(a.email) = lower((select auth.jwt()) ->> 'email')
          and a.role in ('VPPR', 'Ass. VPPR'))
      or exists (select 1 from public.clubs c
        where c.id = (select public.current_club_id())
          and lower(c.president_email) = lower((select auth.jwt()) ->> 'email')
          and c.status = 'approved')
    )
  )
  with check (
    bucket_id = 'club-photos'
    and (storage.foldername(name))[1] = (select public.current_club_id())
    and (
      exists (select 1 from public.excom_appointments a
        where a.club_id = (select public.current_club_id())
          and lower(a.email) = lower((select auth.jwt()) ->> 'email')
          and a.role in ('VPPR', 'Ass. VPPR'))
      or exists (select 1 from public.clubs c
        where c.id = (select public.current_club_id())
          and lower(c.president_email) = lower((select auth.jwt()) ->> 'email')
          and c.status = 'approved')
    )
  );

commit;
