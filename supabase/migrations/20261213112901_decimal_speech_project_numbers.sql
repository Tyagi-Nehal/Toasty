begin;
set local lock_timeout = '5s';

-- Carry forward the current role checks and meeting visibility of each RPC.
do $$
declare
  member_save text := pg_get_functiondef('public.save_meeting_speech(bigint,text,uuid,integer,integer)'::regprocedure);
  guest_save text := pg_get_functiondef('public.save_guest_meeting_speech(bigint,text,text,integer,integer)'::regprocedure);
  speeches text := pg_get_functiondef('public.get_meeting_speeches(bigint)'::regprocedure);
  briefing text := pg_get_functiondef('public.get_meeting_role_briefing(bigint)'::regprocedure);
begin
  if position('p_project_number integer' in member_save) = 0
    or position('p_project_number integer' in guest_save) = 0
    or position('project_number integer' in speeches) = 0
    or position('project_number integer' in briefing) = 0 then
    raise exception 'Unexpected speech project RPC types';
  end if;

  drop function public.get_meeting_role_briefing(bigint);
  drop function public.get_meeting_speeches(bigint);
  drop function public.save_guest_meeting_speech(bigint,text,text,integer,integer);
  drop function public.save_meeting_speech(bigint,text,uuid,integer,integer);

  alter table public.meeting_speeches
    alter column project_number type numeric,
    add constraint meeting_speeches_project_number_max check (project_number <= 2147483647);

  execute replace(member_save, 'p_project_number integer', 'p_project_number numeric');
  execute replace(guest_save, 'p_project_number integer', 'p_project_number numeric');
  execute replace(speeches, 'project_number integer', 'project_number numeric');
  execute replace(briefing, 'project_number integer', 'project_number numeric');
end;
$$;

revoke all on function
  public.save_meeting_speech(bigint,text,uuid,integer,numeric),
  public.save_guest_meeting_speech(bigint,text,text,integer,numeric),
  public.get_meeting_speeches(bigint),
  public.get_meeting_role_briefing(bigint)
from public, anon, service_role;

grant execute on function
  public.save_meeting_speech(bigint,text,uuid,integer,numeric),
  public.save_guest_meeting_speech(bigint,text,text,integer,numeric),
  public.get_meeting_speeches(bigint),
  public.get_meeting_role_briefing(bigint)
to authenticated;

notify pgrst, 'reload schema';
commit;
