-- Read-only catalog export. Run in the dashboard SQL Editor as postgres.
-- Download the single result as CSV; architecture is a JSON array.
-- Do not export cron.command, Vault contents, Auth users, or application rows.
select jsonb_agg(to_jsonb(component) order by kind, name, definition) as architecture
from (
  select 'columns' as kind, table_name as name,
    jsonb_agg(jsonb_build_object(
      'name', column_name, 'type', udt_name, 'nullable', is_nullable,
      'default', column_default, 'identity', is_identity,
      'identity_generation', identity_generation
    ) order by ordinal_position)::text as definition
  from information_schema.columns where table_schema = 'public'
  group by table_name
  union all
  select 'policy', schemaname || '.' || tablename || '.' || policyname,
    jsonb_build_object('roles', roles, 'command', cmd, 'using', qual, 'check', with_check)::text
  from pg_policies where schemaname in ('public', 'storage')
  union all
  select 'function', p.proname, pg_get_functiondef(p.oid)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
  union all
  select 'constraint', conrelid::regclass::text || '.' || conname, pg_get_constraintdef(oid)
  from pg_constraint where connamespace = 'public'::regnamespace
  union all
  select 'index', tablename || '.' || indexname, indexdef
  from pg_indexes where schemaname = 'public'
  union all
  select 'table', relname, jsonb_build_object('rls', relrowsecurity)::text
  from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
  union all
  select 'grant', table_name || '.' || grantee, privilege_type
  from information_schema.role_table_grants where table_schema = 'public'
  union all
  select 'trigger', event_object_table || '.' || trigger_name, action_statement
  from information_schema.triggers where trigger_schema = 'public'
  union all
  select 'function_grant', routine_name || '.' || grantee, privilege_type
  from information_schema.routine_privileges where routine_schema = 'public'
  union all
  select 'column_grant', c.table_name || '.' || c.column_name || '.' || c.grantee, c.privilege_type
  from information_schema.column_privileges c
  where c.table_schema = 'public' and not exists (
    select 1 from information_schema.role_table_grants t
    where t.table_schema = c.table_schema and t.table_name = c.table_name
      and t.grantee = c.grantee and t.privilege_type = c.privilege_type
  )
) component;
