begin;
-- Return only display information for assigned guests, never guest-list emails.
create function public.get_meeting_guest_role_names(p_meeting_id bigint)
returns table(role_id text,name text,designation text)
language sql stable security definer set search_path='' as $$
 select a.role_id,g.name,g.designation
 from public.meeting_role_assignments a
 join public.meeting_guests g on g.meeting_id=a.meeting_id and g.club_id=a.club_id
   and g.email=lower(a.taken_by_email) and g.revoked_at is null
 join public.meetings m on m.id=a.meeting_id and m.club_id=a.club_id
 where auth.uid() is not null and a.meeting_id=p_meeting_id and a.status in ('taken','auto')
   and (m.club_id=public.current_club_id() or toasty_private.is_invited_meeting(m.id));
$$;
revoke all on function public.get_meeting_guest_role_names(bigint) from public,anon;
grant execute on function public.get_meeting_guest_role_names(bigint) to authenticated;
notify pgrst,'reload schema';
commit;
