begin;

create function toasty_private.award_saa_meeting_service(p_enabled_since timestamptz, p_now timestamptz default now())
returns integer
language sql
set search_path = ''
as $$
  with eligible as (
    select m.id, m.club_id, m.label, lower(assignment.taken_by_email) as email,
      case when btrim(m.time) ~* '^((0?[1-9]|1[0-2]):[0-5][0-9] ?(am|pm)|([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?)$'
        then (m.meeting_date + btrim(m.time)::time) at time zone c.timezone end as starts_at
    from public.meetings m
    join public.clubs c on c.id = m.club_id and c.status = 'approved'
    join public.meeting_role_assignments assignment
      on assignment.meeting_id = m.id and assignment.club_id = m.club_id
      and assignment.role_id = 'saa' and assignment.status in ('auto','taken')
    where not m.cancelled
      and m.meeting_date between (p_now at time zone c.timezone)::date - 7 and (p_now at time zone c.timezone)::date
      and exists (
        select 1 from public.excom_appointments officer
        where officer.club_id = m.club_id and officer.role = 'SAA'
          and lower(officer.email) = lower(assignment.taken_by_email)
      )
  ), awarded as (
    insert into public.excom_points(club_id, meeting_id, role, email, category, points, note)
    select club_id, id, 'SAA', email, 'saa_meeting_service', 12, 'Served as SAA for ' || label
    from eligible where starts_at between p_enabled_since and p_now
    on conflict do nothing
    returning 1
  )
  select count(*)::integer from awarded;
$$;

revoke all on function toasty_private.award_saa_meeting_service(timestamptz,timestamptz)
  from public, anon, authenticated;

-- Pass the deployment instant to avoid scoring past meetings retroactively.
select cron.schedule(
  'award-saa-meeting-service',
  '7,22,37,52 * * * *',
  format('select toasty_private.award_saa_meeting_service(%L::timestamptz)', clock_timestamp())
);

commit;
