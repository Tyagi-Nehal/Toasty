# Toasty

Toasty is a web platform for Toastmasters clubs that automates the manual
work of running weekly meetings — role assignment, agenda generation,
attendance, voting, minutes, membership renewals, and more — while giving
members a single place to see what's happening in their club.

It's built to support multiple clubs, not just one: anyone can register
their club, get their ExCom set up, and start running meetings through
Toasty.

**Live:** [toasty-pi.vercel.app](https://toasty-pi.vercel.app)

## What it does

**For members**
- Real Google sign-in, approved by the club's VPM (or pre-registered
  directly if they can't create their own account)
- Self-select an open role for the next meeting, or get auto-assigned one
  based on attendance, role recency, and rotation fairness
- View the finalized agenda, vote in the post-meeting poll, browse photo
  memories and past ExCom, and submit private feedback to the President

**For ExCom officers**
- Role-specific dashboards (VPE, VPM, VPPR, Secretary, Treasurer, SAA,
  President), each scoped to that officer's own tools via real
  permission checks — not just hidden nav links
- VPE: role board with manual override + a scheduled auto-assign that
  runs on its own, agenda editor with send/diff tracking
- Secretary: attendance and Minutes of Meeting submission
- VPM: new member approvals, referral points, member pre-registration
- Treasurer: renewal management with multi-cycle renewals
- VPPR: meeting photo/certificate uploads
- SAA: live voting poll editor
- President: ExCom appointments (direct or via application review),
  club-wide feedback inbox
- A monthly points system per officer, computed automatically from real
  actions (on-time submissions, approvals, renewals, etc.), with
  individual credit for Associate officers

## Tech stack

- **Frontend:** React 19 + Vite, Tailwind CSS
- **Backend:** Supabase (Postgres + Row Level Security + Auth) — no
  separate backend server; the frontend talks to Supabase directly, with
  RLS as the real security boundary
- **Auth:** Google OAuth via Supabase Auth
- **Scheduled jobs:** a Supabase Edge Function (Deno) on `pg_cron`/`pg_net`
  for automatic role auto-assignment
- **Deployment:** Vercel

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in your Supabase project URL/anon key
npm run dev
```

You'll also need a Supabase project of your own connected via the env
vars above.

## Supabase architecture

The existing production project is **Toasty** (`ymfvktsorlbzcctyyokf`),
[open dashboard](https://supabase.com/dashboard/project/ymfvktsorlbzcctyyokf).
The local `.env.local` points to it. Configuration was inspected through the
signed-in dashboard on **8 December 2026**; that browser session is separate
from CLI/MCP authentication.

```mermaid
flowchart LR
  App[React / Vite on Vercel] --> Auth[Supabase Auth / Google OAuth]
  App --> API[Supabase Data API / user JWT]
  API --> DB[Postgres / RLS / club isolation]
  App --> Storage[Storage / club-photos]
  Cron[pg_cron / hourly] --> Net[pg_net / secret header]
  Net --> Edge[auto-assign-cutoff Edge Function]
  Edge --> DB
```

The browser uses the anonymous/public key and the signed-in user's JWT.
RLS supplies the server-enforced authorization boundary. The Edge Function
uses its server-side service-role key to process every approved club.
`current_club_id()` resolves a validated selection in `user_active_club`,
then falls back to the caller's presidency, appointment, or signup. Role
checks and club checks must both hold for officer operations.

The 8 December database inventory recorded **30 public tables**, all with RLS enabled,
**73 public-table policies**, **2 Storage policies**, and **17 functions**.

| Area | Tables |
| --- | --- |
| Registration and access | `clubs`, `president_verifications`, `member_signups`, `excom_appointments`, `excom_applications`, `user_active_club` |
| Membership and learning | `members`, `member_renewals`, `club_mentors`, `pathway_enrollments`, `pathway_entries`, `pathway_history` |
| Meeting operations | `meetings`, `meeting_role_assignments`, `role_history`, `role_notifications`, `agendas`, `attendance`, `moms` |
| Voting | `polls`, `poll_votes` |
| Points and awards | `member_points`, `excom_points`, `excom_point_deductions`, `monthly_awards` |
| Public club content | `club_content_blocks`, `club_page_photos`, `excom_profiles`, `meeting_photos` |
| Private feedback | `feedback` |

The complete observed columns, constraints, indexes, policies, triggers,
function bodies, and grants are in
[`supabase/architecture.snapshot.json`](supabase/architecture.snapshot.json).
This contains metadata only; it is an inventory, not a restorable dump.
Live RPCs also cover token-based public polls, pathway permissions/auditing,
President point deductions, visit meetings, and concurrent agenda edits.
Some of these capabilities are newer than this checkout's frontend.

Google OAuth and Email auth are enabled; anonymous sign-in is disabled.
The Auth site URL is `https://toasty-pi.vercel.app`, with redirect patterns
`https://toasty-pi.vercel.app/**` and `http://localhost:5173/**`.
The founder identity in database policies is `jointoasty@gmail.com`;
`VITE_FOUNDER_EMAILS` controls frontend routing and must agree with the server
policy. Editing that frontend setting does not grant founder access.

The public `club-photos` bucket stores club-prefixed image paths. Public URLs
serve images; writes require a President, VPPR, or Associate VPPR in the selected
club and a matching path prefix. The hourly `auto-assign-cutoff` job uses
`pg_cron`, `pg_net`, and an `x-cron-secret` header. Its request timeout was
increased from 5 to 30 seconds after an observed timeout. A manual verification
returned HTTP 200 with `no open roles`. Inspect `net._http_response` for actual
HTTP outcomes; cron's `succeeded` status only confirms dispatch.

### Working on the backend

The official [Supabase skills](https://github.com/supabase/agent-skills) are
installed at user level as `supabase` and `supabase-postgres-best-practices`.
They are available from the next chat turn; [AGENTS.md](AGENTS.md) connects future
work in this repository to those skills and the project inventory.

Run `npm run supabase:check` for a read-only connection, Google provider,
public endpoint, and anonymous-access smoke check. It reads `.env.local`
without logging credentials. Signed-in RLS fixture tests are saved in
[`supabase/tests/registration-and-storage.sql`](supabase/tests/registration-and-storage.sql);
they were exercised in the dashboard and roll back their rows.
Applied SQL corrections are retained under `supabase/operations/`.

**Do not replay `supabase/schema.sql` against production.** It is a historical
incremental script and lacks four live tables plus newer RPCs, constraints,
and policies. For a fresh environment or managed migration workflow, first
obtain an authenticated schema dump and reconcile migration history. The
snapshot does not replace that baseline. The frontend key in `.env.local`
cannot administer the project, and no persistent CLI/MCP login was established.

The Security Advisor reported 0 errors and 20 warnings at inspection time,
including mutable trigger search paths, public bucket listing, and callable
security-definer functions. Several RPCs intentionally serve public or
signed-in clients; review their authorization individually before changing
grants. The smoke checks and targeted policy fixes are not a complete audit.

## Agenda logistics update — 11 December 2026

The agenda editor lists meeting dates in ascending order and defaults to the
nearest non-cancelled date after today (today or the latest meeting is the
fallback when there are no later dates). Online meetings show a Link, Offline
meetings show a Venue, and Hybrid meetings show both.

Assigned SAAs can save mode, venue, and link from their role card on Dashboard
or Roles. The equivalent cards expose Theme for TMOD and Word of the Day with
Meaning for the Grammarian. VPE/President agenda edits can override these
values; unrelated edits preserve newer role-holder contributions.

The additive migration
`supabase/migrations/20261211154305_agenda_meeting_mode.sql` was applied to
production through the dashboard. It adds two agenda columns, an assigned-SAA
RPC, and extends the existing VPE draft RPC. Existing RLS policies remain in
place. `supabase/tests/agenda-meeting-mode.sql` passed with rolled-back fixtures,
covering SAA access, VPE override, concurrent header preservation, cross-club
denial, wrong-role denial, unsafe links, and anonymous denial.

The architecture snapshot above remains the 8 December inventory; this update
adds an eighteenth public function. The refreshed Security Advisor has 0 errors
and 21 warnings, including the expected signed-in security-definer advisory for
the guarded SAA RPC. No anonymous execute privilege was granted.

Run `node --test tests/agendaDetails.test.mjs` for date and logistics checks.
Frontend changes are local until deployed; the backend migration is live.

## Club Configurations and regular schedules — 11 December 2026

VPEs (including Associate VPEs and the President) can open **ExCom → Quick
Actions → Club Configurations**. The page saves the booking window (1–52
meetings), regular weekly meeting day, and regular meeting time. Existing
clubs default to one bookable upcoming meeting.

The member dashboard lists the next X active meetings, with each meeting's
roles and agenda linked directly. Members can book one role per meeting;
VPE overrides, finalized-meeting restrictions, active-membership checks, and
club isolation remain enforced. Changing X preserves existing assignments.

On meeting-list load and after configuration saves, a guarded server function
ensures X upcoming meetings exist, with all 15 standard role slots. It uses
the club's timezone, skips cancelled dates, and remembers the original weekly
slot after a meeting is rescheduled. Repeated loads are safe. Schedule changes
apply to newly created meetings; existing meetings and bookings stay in place.

Presidents select an IANA timezone when registering a club. The two existing
Indian clubs were initialized to `Asia/Kolkata`. Booking windows and day-end
checks follow club time, including DST, instead of a member's device timezone.

New/reset agendas default to 15 minutes of networking before the configured
regular start: **5 PM → networking 4:45–5 PM**, then the SAA opening. Morning
meetings work too. Existing agenda start-time edits survive regeneration.
The time dropdown supports the entire day, and printouts use the club timezone.
VPEs can open **Club Configurations → Change agenda defaults** to view and save
all 16 segment durations (1–180 whole minutes). Speaker segments repeat per
speaker. Opening networking is subtracted from the regular meeting time so the
SAA opening stays on time. Defaults affect generation/reset, preserving existing
agenda edits until regeneration. The independent save RPC reuses existing club
RLS and preserves booking, schedule, and speaker-count settings.

The booking-window and schedule migrations after the agenda-mode migration
were applied through the dashboard. The 8 December architecture snapshot is
historical; these migrations add `club_configurations` and the schedule RPCs.
Security Advisor reported 0 errors and 22 warnings, including the expected
signed-in security-definer advisory for the guarded scheduler. The scheduler
and configuration-saving RPCs have no anonymous execute access.

Verified with rolled-back SQL fixtures in
`supabase/tests/club-configurations-booking-window.sql` and
`supabase/tests/club-schedule-timezone.sql`, plus `node --test tests/*.test.mjs`.
The frontend remains local until deployed.

The 12 December speaker-default migration adds **Default number of speakers**
(any positive whole number, initially 3) in Club Configurations. New weekly and manually created
meetings get exactly that many numbered speaker/evaluator pairs, plus the
other standard roles. Changing the default preserves existing role boards
and assignments. Older clients that omit this setting preserve its saved value.
The migration is live; `supabase/tests/club-default-speakers.sql` passed in the
dashboard with rolled-back fixtures, including officer authorization and club
isolation. The Security Advisor remains at 0 errors and 22 existing warnings.

View Role Status uses one **Add a speaker** option. Each click allocates the
highest existing speaker number plus one and opens the matching evaluator in
one transaction. Numbered pairs can extend beyond eight on an individual
meeting; Club Configurations also accepts counts above eight. Removing a speaker removes its evaluator,
with both assignments reviewed before deletion. A stale confirmation is rejected
if either assignee changes. Existing orphan evaluator assignments are preserved.
The pair RPC migration is live; `supabase/tests/meeting-speaker-pairs.sql` passed
against production with rolled-back fixtures. Both functions use caller RLS.

Club test-admin support uses a separate server-owned Auth metadata grant, not
fake officer appointments. Approved admins see all officer Quick Actions and
SAA/TMOD/Grammarian testing forms in Roles. The server checks Auth UID and current
metadata for every permission check, so removing the grant takes effect without
waiting for JWT expiry. Founder approvals, other clubs, and direct award/points
ledger rewrites are excluded. The permission migration and owner-only grant
operation are separate; publishing the frontend alone does not grant admin access.
On 12 December 2026, the permission migration and explicit grant were applied for
`faizaannasir06@gmail.com` in MAHE Bengaluru Toastmasters Club. Live rolled-back
verification confirmed operational writes, cross-club denial, and founder
approval restrictions; the production dashboard displayed ADMIN and all officer
actions after refresh.

The agenda-defaults, member-SAA/numbering, speech-project, and guest-invitation
migrations are live as of 12 December 2026. Security Advisor reported 0 errors
and 26 warnings, including the four new authenticated-only, explicitly guarded
speech/invitation RPCs. The cutoff Edge Function was updated
to include SAA in its ordinary member assignment pool; PO stays officer-only.
Existing SAA assignments are preserved. SAA logistics editing follows the actual
meeting assignment; holding an SAA officer appointment alone grants no logistics
rights. Poll administration now belongs to VPE/President Quick Actions.

Attendance viewing/submission, MOM submission, and published minutes use date
selectors sorted by actual meeting dates. Historical lists default to the latest
available meeting; upcoming lists default to the nearest future meeting.
Numeric agenda labels sequence upcoming regular meetings chronologically after
the edited number, skipping custom labels, cancelled meetings and locked history.
Automatic creation follows the preceding regular meeting number rather than a
historical row count. MAHE's upcoming sequence was verified as 38–42.

VPE **Pathway Progress** lists members' enrolled paths, recorded projects and
speech declarations. Speakers declare their enrolled pathway, numeric Level
(1–5), and Project number in Roles; paired evaluators receive only the selected
project details, without broader access to private pathway notes. Reassignment
and cancellation hide stale declarations. External invited speakers can declare
their path without being enrolled into the host club.

Each meeting's guest list sits above the notification log in Role Management.
The VPE records designation, name and normalized email; assignment and agenda
name selectors include that meeting's guests. Invitations open from **My invitations** on a separate page, grouped once per
club. Selecting a club shows its past/future invited meetings on the right.
A meeting opens the existing member dashboard and navigation; every meeting
selector is restricted to that club’s invitations. The home page retains its
original content. Public home/club headers include Sign out, and signed-in users
see My dashboard or My invitations instead of the club hero Login prompt. **Guests view roles; the VPE
assigns them.** Assigned guests can contribute their SAA/TMOD/Grammarian or speech
fields, but cannot self-book, override assignments, or edit the full agenda.
Invitations never alter `current_club_id()` or manufacture membership. RLS adds
meeting-specific reads to meetings, role boards, agendas, minutes, attendance
and photo metadata; other meetings,
private club data and other guests' emails remain inaccessible. The private
invitation helper checks the current confirmed Auth identity and revocation flag.
`supabase/tests/meeting-guest-access.sql` passed against production with rolled-back
fixtures: direct allowed/denied reads and writes, revocation, sequential numbering,
and nine speaker/evaluator pairs. No fixture data was retained. The follow-up member-view policies were tested
live for allowed reads, denied guest writes, hidden meetings, and revocation.
Agenda generation and role-board synchronization use a scoped display-only RPC
for active assigned guests, preserving Guest/DTM designations and full guest
names. Existing automatic rows are corrected on refresh; deliberate VPE name
overrides remain intact. The reported evaluator now displays “Guest Faizaan Temporary”.

Members and invited guests can save a reusable introduction in **My Profile**.
A dismissible profile-completion prompt links to `/profile#introduction` when
no introduction has been added. Dismissal lasts for the signed-in browser session;
signing out resets it. Relevant hosts see an explicit missing-introduction message.
The Roles page uses a server-filtered briefing: SAA → PO; PO → TMOD; TMOD → GE,
evaluators, speakers and TTM; GE → Timer, Ah-Counter, Grammarian and Listener.
A speaker saves their meeting speech title independently of pathway enrollment.
Their paired evaluator sees title, pathway, level and project; TMOD receives
speaker titles without the private project details. Saved titles are tied to the
current assignment email, so reassignment and invitation revocation hide stale
information. Profile introductions and title stores have RLS and no direct
client table grants; the guarded RPCs expose only the allowed self/role data.
`supabase/tests/meeting-introductions.sql` passed live with rolled-back fixtures.
Security Advisor reported 0 errors and 31 warnings after this migration, including
four new authenticated-only, explicitly guarded RPC advisories.
VPE override selectors and agenda name selectors offer **TBD (to be decided)**.
A TBD assignment has no recipient email and renders as plain `TBD` in generated,
synchronized and sent agendas; it never receives a TM/Guest/DTM prefix.

## Development commands

```bash
npm run build     # production build
npm run preview   # preview the production build locally
npm run lint       # oxlint
```

## Integration with main — 11 December 2026

Integrated main through `e951ec8`. One shared
`RoleAgendaDetails` form handles TMOD theme, Grammarian word/meaning, and SAA
mode/link/venue. The agenda store keeps one queued save path and one original
header snapshot, including logistics, so unrelated VPE edits preserve role
holders' newer contributions. Upstream officer-name synchronization and manual
overrides are retained. The fixed 31 December 2026 role-selection cutoff and its
unused helper/test were superseded by the VPE-configured rolling booking window.
Pathways, President deductions, QR voting, attendance, and navigation changes
from main are retained. The historical base `role-agenda-details.sql` must precede
the logistics migration; do not replay it against production after that migration.

The Best ExCom investigation used read-only production queries. MAHE Bengaluru's
recorded VPM awards are September 80, October 95, and November 85. The ledger
currently sums to 80, 105, and 85 respectively. Each month has one 80-point
`new_member_registered` entry; October adds two 10-point attendance entries and
5 growth points, November adds 5 growth points. This is the intended scoring
rule introduced in commit `ee0e4da`: one signup reaches the routine 80-point
ceiling, while other roles typically need four meetings of timely duty actions.
It makes VPM comparatively easy to score above 80 when bonuses are added.

Award history is an insert-only snapshot (`on conflict do nothing`), explaining
why October's stored 95 is not refreshed to the current 105. This can also retain
old winners if later ledger corrections change rankings. MAHE has no President
deduction records. Deductions, when made, are negative `excom_points` ledger rows
and participate in sums. This merge does not rebalance scoring or rewrite awards.
