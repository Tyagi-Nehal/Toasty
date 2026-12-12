# Supabase work

Use the official `supabase` and `supabase-postgres-best-practices` skills for
Supabase work. They are installed for this user at
`~/.codex/skills/supabase/SKILL.md` and
`~/.codex/skills/supabase-postgres-best-practices/SKILL.md`.
On another machine, install them from `supabase/agent-skills` before use.

Read the Supabase architecture section in README.md and
`supabase/architecture.snapshot.json` first. The connected project is
`ymfvktsorlbzcctyyokf` (Toasty production). Inspect live state before changes;
the snapshot is dated, and `supabase/schema.sql` predates several live features.
Do not replay the historical schema against production or reset the database.

Keep `.env.local` private. Never print keys or copy service-role, database,
OAuth, or management credentials into frontend variables or tracked files.
The frontend anonymous key does not authorize database administration.
Browser sign-in and installed skills do not create a persistent CLI/MCP login.

Preserve club isolation, founder approval, and officer authorization in RLS.
Test both allowed and denied operations after policy changes. See
`supabase/tests/registration-and-storage.sql` for rolled-back fixture tests.
For cron checks, inspect `net._http_response` as well as `cron.job_run_details`;
a successful dispatch does not prove the Edge Function succeeded.

Club Configurations is a VPE Quick Action. Later migrations under
`supabase/migrations/` add the booking window, regular schedule, club timezone,
and automatic weekly provisioning. `getMeetings()` now ensures the configured
future window and can create scheduled meetings; use direct catalog queries
for strictly read-only inspections. Scheduling preserves cancellations and
original slots of rescheduled meetings. New/reset agendas start networking
15 minutes before the configured regular meeting time.

`20261212080356_club_default_speaker_count.sql` adds the 1–8 speaker default.
The scheduler and manual meeting creation use matching evaluator slots. Do not
resize existing meetings when this default changes. The save-config RPC has
one four-argument signature; its optional final argument preserves the saved
speaker count for older clients. See `supabase/tests/club-default-speakers.sql`.

`20261212081628_meeting_speaker_pairs.sql` adds caller-authorized pair RPCs for
View Role Status. Allocate the next speaker number on the server; remove its
evaluator in the same transaction and compare the reviewed assignment snapshot.
Individual meetings support numbered pairs beyond the 1–8 club-default range.

Club test admins are separate from real ExCom appointments. Authorization is
resolved by Auth UID from server-owned `auth.users.raw_app_meta_data` under
`club_test_admin_clubs`, limited to approved club IDs. Never infer this role
from frontend email lists, user_metadata, or editable account-cache flags.
The owner-only grant operation is separate from the permission migration.
Founder approvals and cross-club access are not included in club test-admin access.

Use `npm run supabase:check`, `npm run build`, and `npm run lint` for relevant
verification. The connection check uses only read-only requests and the public
key. Management work requires separately authenticated CLI/MCP or dashboard.
