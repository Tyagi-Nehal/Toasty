-- Run in the dashboard SQL Editor as postgres. Verified live 2026-12-08.
-- Requires one approved club and president. All fixture rows roll back.
-- Identity sequences can advance even when transactions roll back.
-- Storage tests exercise metadata RLS, not file transfer through Storage API.
begin;
select set_config('request.jwt.claims', '{}', true);

do $$
declare
  verified_email text;
begin
  select email into strict verified_email from public.president_verifications
    where status = 'approved' limit 1;
  begin
    set local role anon;
    insert into public.president_verifications(name, email, status)
      values ('RLS test', 'rls-test@example.invalid', 'approved');
    raise exception 'FAIL: anonymous president approval accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    set local role anon;
    insert into public.president_verifications(name, email)
      values ('RLS test', 'rls-test@example.invalid');
    raise exception using errcode = 'ZX001', message = 'pending president passed';
  exception when sqlstate 'ZX001' then null;
  end;
  begin
    set local role anon;
    insert into public.clubs(id, name, president_email, status)
      values ('__rls_test_' || gen_random_uuid(), 'RLS test', verified_email, 'approved');
    raise exception 'FAIL: anonymous club approval accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    set local role anon;
    insert into public.clubs(id, name, president_email)
      values ('__rls_test_' || gen_random_uuid(), 'RLS test', verified_email);
    raise exception using errcode = 'ZX001', message = 'pending club passed';
  exception when sqlstate 'ZX001' then null;
  end;
end;
$$;
reset role;

do $$
declare
  president_email text;
  cid text;
  object_id uuid;
  changed int;
begin
  select id, c.president_email into strict cid, president_email from public.clubs c
    where status = 'approved' order by id limit 1;
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', '00000000-0000-0000-0000-000000000001',
    'email', president_email, 'role', 'authenticated')::text, true);
  begin
    set local role authenticated;
    insert into storage.objects(bucket_id, name)
      values ('club-photos', cid || '/__rls_test/' || gen_random_uuid() || '.jpg');
    raise exception using errcode = 'ZX001', message = 'officer upload passed';
  exception when sqlstate 'ZX001' then null;
  end;
  begin
    set local role authenticated;
    insert into storage.objects(bucket_id, name)
      values ('club-photos', '__other_club/__rls_test/' || gen_random_uuid() || '.jpg');
    raise exception 'FAIL: cross-club upload accepted';
  exception when insufficient_privilege then null;
  end;
  insert into storage.objects(bucket_id, name)
    values ('club-photos', '__other_club/__rls_test/' || gen_random_uuid() || '.jpg')
    returning id into object_id;
  set local role authenticated;
  update storage.objects set metadata = '{}'::jsonb where id = object_id;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'FAIL: cross-club update accepted'; end if;
  reset role;

  insert into public.member_signups(name, email, status, club_id)
    values ('RLS test', 'rls-member-test@example.invalid', 'approved', cid);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', '00000000-0000-0000-0000-000000000002',
    'email', 'rls-member-test@example.invalid', 'role', 'authenticated')::text, true);
  begin
    set local role authenticated;
    insert into storage.objects(bucket_id, name)
      values ('club-photos', cid || '/__rls_test/' || gen_random_uuid() || '.jpg');
    raise exception 'FAIL: regular member upload accepted';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
select 'PASS: pending registration and officer uploads allowed; self-approval and unauthorized writes denied' as result;
rollback;
