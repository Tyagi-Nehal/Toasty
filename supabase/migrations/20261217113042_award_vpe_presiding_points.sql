begin;
set local lock_timeout = '5s';

create unique index excom_vpe_presiding_once_per_meeting
  on public.excom_points (club_id, meeting_id)
  where category = 'vpe_meeting_presided';

commit;
