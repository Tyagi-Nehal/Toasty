-- Applied 2026-12-08 after a pg_net 5000ms timeout. Safe to repeat.
-- Retains the existing job schedule, URL, and secret headers inside Postgres.
-- Does not return or persist the command/credentials outside the database.
do $$
declare
  job record;
  updated text;
begin
  select jobid, command into strict job from cron.job
    where jobname = 'auto-assign-cutoff';
  if substring(job.command from 'timeout_milliseconds[^0-9]*([0-9]+)') = '30000' then
    return;
  end if;
  updated := regexp_replace(job.command,
    '(timeout_milliseconds[^0-9]*)5000', '\130000');
  if updated = job.command then
    raise exception 'Expected 5000ms timeout missing; inspect the job before changing it.';
  end if;
  perform cron.alter_job(job.jobid, command := updated);
end;
$$;
