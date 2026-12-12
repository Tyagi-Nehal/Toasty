-- Explicit owner-only grant requested for Faizaan. Run after reviewing the
-- club_test_admin_access migration. This does not appoint or replace officers.
begin;
do $$
declare
  target uuid;
  cid text := 'mahe-bengaluru-toastmasters-club';
begin
  select id into strict target from auth.users
    where lower(email)='faizaannasir06@gmail.com' and email_confirmed_at is not null for update;
  if not exists(select 1 from public.clubs where id=cid and status='approved')
    or not (exists(select 1 from public.excom_appointments where club_id=cid and lower(email)='faizaannasir06@gmail.com')
      or exists(select 1 from public.member_signups where club_id=cid and lower(email)='faizaannasir06@gmail.com' and status='approved')) then
    raise exception 'Verify the requested account and approved club membership before granting admin.';
  end if;
  update auth.users set raw_app_meta_data=jsonb_set(coalesce(raw_app_meta_data,'{}'::jsonb),'{club_test_admin_clubs}',
    (select jsonb_agg(distinct value) from jsonb_array_elements_text(
      coalesce(raw_app_meta_data->'club_test_admin_clubs','[]'::jsonb)||jsonb_build_array(cid)) values_(value)))
    where id=target;
end;
$$;
commit;
