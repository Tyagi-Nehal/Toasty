-- Toasty — historical incremental Supabase schema.
-- This file predates live pathways, public poll RPCs, and other production
-- changes. Do not replay it against production. See README.md and
-- architecture.snapshot.json for the observed 2026-12-08 architecture.
-- Replaces the retired MySQL schema (server/schema.sql, now deleted).

create table if not exists president_verifications (
  id bigint generated always as identity primary key,
  name text not null,
  member_id text,
  club_name text,
  email text not null,
  phone text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_at timestamptz not null default now()
);

create table if not exists clubs (
  id text primary key,
  name text not null,
  club_id text,
  district text,
  area text,
  members int,
  founded_year int,
  city text,
  country text,
  location text,
  president_name text,
  president_email text not null,
  meeting_day text,
  meeting_time text,
  meeting_location text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_at timestamptz not null default now()
);

-- Mirrors the old Express 403 check: a club can only be inserted if its
-- president_email matches an approved president_verifications row.
create or replace function check_president_verified()
returns trigger as $$
begin
  if not exists (
    select 1 from president_verifications
    where lower(email) = lower(new.president_email)
      and status = 'approved'
  ) then
    raise exception 'You are not a registered president.';
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_check_president on clubs;
create trigger trg_check_president
  before insert on clubs
  for each row execute function check_president_verified();

-- RLS: locked down to real authenticated founder access (real Google
-- Sign-In via Supabase Auth now exists — see AuthContext.jsx /
-- mockFounderAuth.js). Public read is limited to approved rows only;
-- pending rows (containing applicants' PII) and all approve/reject
-- updates require the signed-in JWT's email to match the founder email
-- below, which must stay in sync with VITE_FOUNDER_EMAILS in .env.local.
alter table clubs enable row level security;
alter table president_verifications enable row level security;

drop policy if exists "clubs anon select" on clubs;
drop policy if exists "clubs anon update" on clubs;
drop policy if exists "presidents anon select" on president_verifications;
drop policy if exists "presidents anon update" on president_verifications;

drop policy if exists "clubs public select approved" on clubs;
create policy "clubs public select approved" on clubs
  for select using (status = 'approved');
drop policy if exists "clubs founder select all" on clubs;
create policy "clubs founder select all" on clubs
  for select using (lower(auth.jwt() ->> 'email') = 'jointoasty@gmail.com');
drop policy if exists "clubs anon insert" on clubs;
create policy "clubs anon insert" on clubs for insert with check (status = 'pending');
drop policy if exists "clubs founder update" on clubs;
create policy "clubs founder update" on clubs
  for update using (lower(auth.jwt() ->> 'email') = 'jointoasty@gmail.com');

drop policy if exists "presidents public select approved" on president_verifications;
create policy "presidents public select approved" on president_verifications
  for select using (status = 'approved');
drop policy if exists "presidents founder select all" on president_verifications;
create policy "presidents founder select all" on president_verifications
  for select using (lower(auth.jwt() ->> 'email') = 'jointoasty@gmail.com');
drop policy if exists "presidents anon insert" on president_verifications;
create policy "presidents anon insert" on president_verifications for insert with check (status = 'pending');
drop policy if exists "presidents founder update" on president_verifications;
create policy "presidents founder update" on president_verifications
  for update using (lower(auth.jwt() ->> 'email') = 'jointoasty@gmail.com');

-- RLS policies only take effect once the role has base table privileges.
-- "Automatically expose new tables" was left off, so these tables didn't
-- get the usual auto-grant — add it explicitly.
grant usage on schema public to anon, authenticated;
grant select, insert, update on clubs to anon, authenticated;
grant select, insert, update on president_verifications to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

-- Column-level tightening: the public (anonymous) verifyPresident() check
-- only ever needs an approved president's name (plus email/status, which
-- the query filters on) — phone and member_id are PII with no legitimate
-- public use case, even for already-approved presidents. RLS is row-level
-- only, so this uses a column-level grant instead: revoke anon's blanket
-- column access on this one table and re-grant only the columns needed.
-- (authenticated keeps full-column access — required for the founder's
-- pending-review UI, which needs phone/member_id; Postgres grants can't
-- be conditional on which RLS row-policy matched, so a real signed-in
-- non-founder user could still over-fetch approved rows' extra columns —
-- a much smaller residual than the anonymous/scraping case this closes.)
revoke select on president_verifications from anon;
grant select (name, email, status) on president_verifications to anon;

-- ExCom pre-registration (President registers ExCom members by role +
-- email; that email lands straight on their role's dashboard on first
-- sign-in). Was localStorage-only, per-browser — moved here so it works
-- across devices for real: a President registering someone from their
-- laptop needs that person to be recognized when they sign in from their
-- own phone.
create table if not exists excom_appointments (
  id bigint generated always as identity primary key,
  role text not null,
  name text not null,
  email text not null,
  appointed_by_email text not null,
  appointed_at timestamptz not null default now()
);

-- Same shape as check_president_verified — only a genuinely approved
-- president's email may appear as the appointer.
create or replace function check_appointer_is_verified_president()
returns trigger as $$
begin
  if not exists (
    select 1 from president_verifications
    where lower(email) = lower(new.appointed_by_email)
      and status = 'approved'
  ) then
    raise exception 'You are not a registered president.';
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_check_appointer on excom_appointments;
create trigger trg_check_appointer
  before insert on excom_appointments
  for each row execute function check_appointer_is_verified_president();

alter table excom_appointments enable row level security;

-- No anon access at all here (unlike clubs/president_verifications,
-- there's no public-facing form for this — only the President's own
-- signed-in /register-excom page). SELECT is open to any signed-in user
-- (role/name/email only, no PII like phone numbers) — matches "who's on
-- ExCom" being reasonably public knowledge to other members, while still
-- requiring a real sign-in. INSERT/DELETE require the signed-in JWT
-- email to match appointed_by_email, so a president can only register or
-- remove appointments under their own email.
drop policy if exists "excom authenticated select" on excom_appointments;
create policy "excom authenticated select" on excom_appointments
  for select to authenticated using (true);
drop policy if exists "excom president insert" on excom_appointments;
create policy "excom president insert" on excom_appointments
  for insert to authenticated
  with check (lower(auth.jwt() ->> 'email') = lower(appointed_by_email));
drop policy if exists "excom president delete" on excom_appointments;
create policy "excom president delete" on excom_appointments
  for delete to authenticated
  using (lower(auth.jwt() ->> 'email') = lower(appointed_by_email));

grant select, insert, delete on excom_appointments to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Real member signups (/signup, no role match -> pending). Previously
-- the VPM's Approvals page showed static placeholder names, completely
-- disconnected from real sign-ups, which lived only in the signing-up
-- person's own browser. This table connects the two for real.
create table if not exists member_signups (
  id bigint generated always as identity primary key,
  name text,
  email text not null unique,
  applied_for_excom boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_at timestamptz not null default now(),
  -- Set by approveSignup() — an audit timestamp, not the points source
  -- (VPM's new_member_registered points come from the excom_points ledger
  -- itself, which caps by counting events per month, not by this column).
  approved_at timestamptz
);

alter table member_signups enable row level security;

-- SELECT open to any signed-in user (same reasoning as excom_appointments
-- — low sensitivity, and it means reading back your own freshly-inserted
-- pending row just works, no special case needed). INSERT is self-service
-- only, always starts pending. UPDATE (approve/reject) requires the
-- signed-in JWT email to currently be a VPM (via excom_appointments) or
-- an approved President (via clubs.president_email) — mirrors the
-- "President is a superuser" rule already implemented client-side in
-- hasExcomRole().
drop policy if exists "signups authenticated select" on member_signups;
create policy "signups authenticated select" on member_signups
  for select to authenticated using (true);
drop policy if exists "signups self insert" on member_signups;
create policy "signups self insert" on member_signups
  for insert to authenticated
  with check (lower(auth.jwt() ->> 'email') = lower(email) and status = 'pending');
-- A second, separate insert policy (permissive — either one passing is
-- enough) for the VPM/President to pre-register someone who can't create
-- their own account, mirroring Register ExCom's "add them directly, no
-- separate approval needed" flow. Unlike the self-insert policy above,
-- this one can target any email, but only ever with status already
-- 'approved' — there's no scenario where the VPM needs to insert someone
-- else's row as merely 'pending'.
drop policy if exists "signups vpm or president preregister insert" on member_signups;
create policy "signups vpm or president preregister insert" on member_signups
  for insert to authenticated
  with check (
    status = 'approved'
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPM', 'Ass. VPM')
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
      )
    )
  );
drop policy if exists "signups vpm or president update" on member_signups;
create policy "signups vpm or president update" on member_signups
  for update to authenticated
  using (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPM', 'Ass. VPM')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

grant select, insert, update on member_signups to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Self-service ExCom applications (/signup, "I'm applying for an ExCom
-- position" -> pick a role). Separate from excom_appointments (the real,
-- current holder of a role) — an application only becomes a real
-- appointment once the President approves it (registerExcomMember is
-- called from the approval action, same function the President's manual
-- Register ExCom flow already uses). Runs alongside that manual flow,
-- not instead of it — a President who already knows who they want can
-- still register them directly without waiting on an application.
create table if not exists excom_applications (
  id bigint generated always as identity primary key,
  role text not null,
  name text not null,
  email text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by_email text
);

alter table excom_applications enable row level security;

-- Same shape as member_signups' policies: open select (low sensitivity,
-- matches "who's applying for ExCom" being fine for any signed-in member
-- to see), self-service insert of your own still-pending row, and
-- decide (approve/reject) restricted to an approved President only —
-- unlike member_signups, the VPM has no say here.
drop policy if exists "excom_applications authenticated select" on excom_applications;
create policy "excom_applications authenticated select" on excom_applications
  for select to authenticated using (true);
drop policy if exists "excom_applications self insert" on excom_applications;
create policy "excom_applications self insert" on excom_applications
  for insert to authenticated
  with check (lower(auth.jwt() ->> 'email') = lower(email) and status = 'pending');
drop policy if exists "excom_applications president decide" on excom_applications;
create policy "excom_applications president decide" on excom_applications
  for update to authenticated
  using (
    exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

grant select, insert, update on excom_applications to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Real club roster + role history, for attendance/rotation-based role
-- auto-assignment (replaces a random-placeholder-name shift). Seeded
-- once from the club's real attendance sheet and meeting roster (see
-- accompanying seed SQL) — not a public-facing form, so no anon access.
create table if not exists members (
  id bigint generated always as identity primary key,
  name text not null unique,
  attendance_percentage numeric,
  -- An inactive member is excluded everywhere this roster feeds: the
  -- attendance roster and the role auto-assign candidate pool. Defaults
  -- to false — a roster member only becomes active once the Treasurer
  -- marks them Paid for a term (payment_status below), not merely by
  -- existing in the roster. Kept as a real stored column (not derived
  -- live from payment_status) so it's a single fast filter for
  -- getMembers() without a join on every read.
  is_active boolean not null default false,
  -- Payment/term tracking lives directly on the roster, not on the
  -- separate email-keyed member_renewals table — one consistent,
  -- email-keyed system for attendance/roles/payment status instead.
  -- member_renewals is untouched and still serves the small number of
  -- people with a real signed-up account (a member's own "membership
  -- active until" view).
  payment_status text not null default 'pending' check (payment_status in ('paid', 'pending')),
  membership_start date,
  membership_end date,
  cycle_label text
);

create table if not exists role_history (
  id bigint generated always as identity primary key,
  member_name text not null,
  role_id text not null,
  meeting_date date not null,
  submitted_at timestamptz not null default now()
);

alter table members add column if not exists is_active boolean not null default false;
alter table members add column if not exists is_test_account boolean not null default false;
alter table members alter column is_active set default false;
alter table members add column if not exists payment_status text not null default 'pending';
alter table members drop constraint if exists members_payment_status_check;
alter table members add constraint members_payment_status_check check (payment_status in ('paid', 'pending'));
alter table members add column if not exists membership_start date;
alter table members add column if not exists membership_end date;
alter table members add column if not exists cycle_label text;
-- A member's true identity is their email, not their name — two real
-- people can share a name, and one real person's name can be spelled
-- differently across a re-appointment or a typo. Every path that adds a
-- roster row (ensureRosterMember in mockRosterStore.js, called from an
-- ExCom appointment or an approved signup) always has a real email
-- available, so email is the dedup/join key everywhere (attendance,
-- role_history, renewal), and name is kept purely for display. The old
-- unique constraint on name is dropped since two distinct real people
-- with the same name are now legitimately two different rows.
alter table members add column if not exists email text;
alter table members drop constraint if exists members_name_key;
alter table members drop constraint if exists members_email_key;
alter table members add constraint members_email_key unique (email);
alter table members alter column email set not null;
alter table role_history add column if not exists member_email text;
alter table members enable row level security;
alter table role_history enable row level security;

-- SELECT open to any signed-in user (same reasoning as excom_appointments
-- — a club roster isn't sensitive for a small pilot). Writes restricted
-- to whoever is currently VPE or an approved President (same "who runs
-- role assignment" logic already used for member_signups' VPM/President
-- check).
drop policy if exists "members authenticated select" on members;
create policy "members authenticated select" on members
  for select to authenticated using (true);
-- VPE manages the roster itself (adding/removing members); Treasurer
-- also needs write access now that payment status/term/is_active live
-- directly on this table, not a separate one.
drop policy if exists "members vpe or president write" on members;
drop policy if exists "members vpe, treasurer, or president write" on members;
create policy "members vpe, treasurer, or president write" on members
  for all to authenticated
  using (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email')
      and role in ('VPE', 'Ass. VPE', 'Treasurer', 'Ass. Treasurer')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

drop policy if exists "role_history authenticated select" on role_history;
create policy "role_history authenticated select" on role_history
  for select to authenticated using (true);
drop policy if exists "role_history vpe or president insert" on role_history;
create policy "role_history vpe or president insert" on role_history
  for insert to authenticated
  with check (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPE', 'Ass. VPE')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

grant select, insert, update on members to authenticated;
grant select, insert on role_history to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Real meetings + per-meeting role assignments (was localStorage-only,
-- mockRolesStore.js). "VPE finalizes roles -> shown to members" is
-- meaningless if it only works in one browser, so this moves the whole
-- meetings/roles system here, same as clubs/president/ExCom already are.
create table if not exists meetings (
  id bigint generated always as identity primary key,
  label text not null,
  meeting_date date,
  time text,
  theme text,
  finalized boolean not null default false,
  -- When finalizeMeeting() last ran — used to check the VPE's
  -- finalize-by-Tuesday points rule (see excom_points below).
  finalized_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists meeting_role_assignments (
  id bigint generated always as identity primary key,
  meeting_id bigint not null references meetings(id) on delete cascade,
  role_id text not null,
  status text not null default 'open' check (status in ('open','taken','auto')),
  taken_by_name text,
  taken_by_email text,
  updated_at timestamptz not null default now(),
  unique (meeting_id, role_id)
);

alter table meetings enable row level security;
alter table meeting_role_assignments enable row level security;

-- Everyone signed in needs to see the meeting list and role board.
drop policy if exists "meetings authenticated select" on meetings;
create policy "meetings authenticated select" on meetings
  for select to authenticated using (true);
-- Creating meetings / finalizing is VPE-or-President only.
drop policy if exists "meetings vpe or president write" on meetings;
create policy "meetings vpe or president write" on meetings
  for all to authenticated
  using (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPE', 'Ass. VPE')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

drop policy if exists "assignments authenticated select" on meeting_role_assignments;
create policy "assignments authenticated select" on meeting_role_assignments
  for select to authenticated using (true);
-- VPE/President can insert (seeding a new meeting's role rows).
drop policy if exists "assignments vpe or president insert" on meeting_role_assignments;
create policy "assignments vpe or president insert" on meeting_role_assignments
  for insert to authenticated
  with check (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPE', 'Ass. VPE')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );
-- Update allowed for VPE/President (any row), or a member claiming an
-- open role, or a member releasing a role that's already theirs.
-- Adds accepted_at so a member can acknowledge an auto-assigned role
-- (separate from status, which stays 'auto' either way — accepting
-- doesn't retroactively make it "self-selected").
alter table meeting_role_assignments add column if not exists accepted_at timestamptz;

-- Distinguishes a VPE's deliberate Override from a genuine algorithmic
-- auto-assign or the standing PO/SAA fixed-officer fill — all three set
-- status = 'auto' (see overrideRole/runAutoAssign/fillFixedOfficerRoles
-- in mockRolesStore.js), so without this the member-facing role list had
-- no way to show "Assigned by VPE" instead of "Auto-assigned to X" for a
-- role the VPE specifically hand-picked someone into.
alter table meeting_role_assignments add column if not exists is_override boolean not null default false;

-- Presiding Officer ('po') and Sergeant at Arms ('saa') are excluded from
-- the "status = 'open'" and "unclaimed auto" self-service branches below —
-- those two roles are always the same real ExCom officers and are only
-- ever set by the VPE (or President) via Override, never self-selected
-- or auto-assigned. See VPE_ONLY_ROLE_IDS in mockRolesStore.js.
drop policy if exists "assignments update" on meeting_role_assignments;
create policy "assignments update" on meeting_role_assignments
  for update to authenticated
  using (
    (status = 'open' and role_id not in ('po', 'saa'))
    or lower(taken_by_email) = lower(auth.jwt() ->> 'email')
    -- Claiming/accepting or declining your own not-yet-claimed
    -- auto-assigned role. Auto-assign only ever records taken_by_name
    -- (no email), so without this clause a member could never actually
    -- act on their own auto-assigned role — a real bug found while
    -- wiring up Accept, not new looseness added for it.
    or (status = 'auto' and taken_by_email is null and role_id not in ('po', 'saa'))
    or exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPE', 'Ass. VPE')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  )
  with check (
    lower(taken_by_email) = lower(auth.jwt() ->> 'email')
    or (taken_by_email is null and role_id not in ('po', 'saa'))
    or exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPE', 'Ass. VPE')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

-- Removing a role from a meeting entirely (e.g. no Table Topics this
-- week) is VPE/President only — same as adding one via insert above.
drop policy if exists "assignments vpe or president delete" on meeting_role_assignments;
create policy "assignments vpe or president delete" on meeting_role_assignments
  for delete to authenticated
  using (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPE', 'Ass. VPE')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

grant select, insert, update on meetings to authenticated;
grant select, insert, update, delete on meeting_role_assignments to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Per-meeting agenda (was localStorage-only, mockAgendaStore.js) — a VPE
-- editing the agenda on their own device was invisible to members on
-- theirs, same cross-device gap meetings/roles had before. Rows are
-- stored as a JSONB array since the VPE can freely add/remove/reorder
-- them (a different speaker count every meeting) — no separate rows
-- table needed for that flexibility.
create table if not exists agendas (
  id bigint generated always as identity primary key,
  meeting_id bigint not null unique references meetings(id) on delete cascade,
  date_label text,
  theme text,
  word_of_day text,
  meaning text,
  venue text,
  overall_start_time text,
  overall_end_time text,
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  sent_snapshot jsonb
);

-- Free-text catch-all for anything that doesn't fit the role-based row
-- structure — a fun/game session, a special announcement, etc. Shown
-- alongside Theme/Word of the Day/Venue, not tied to any role.
alter table agendas add column if not exists others text;

alter table agendas enable row level security;

drop policy if exists "agendas authenticated select" on agendas;
create policy "agendas authenticated select" on agendas
  for select to authenticated using (true);
drop policy if exists "agendas vpe or president write" on agendas;
create policy "agendas vpe or president write" on agendas
  for all to authenticated
  using (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPE', 'Ass. VPE')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

grant select, insert, update on agendas to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Real Treasurer-controlled membership renewals (was fully fabricated —
-- mockRenewals.js's 4 placeholder names, self-service UTR flow). Kept
-- separate from `members` (VPE's attendance-roster domain) so this has
-- its own clean RLS boundary instead of a cross-permission leak into
-- attendance data. Active/inactive isn't its own column — it's derived
-- from membership_end at read time (see mockMembershipStore.js).
create table if not exists member_renewals (
  id bigint generated always as identity primary key,
  member_name text not null,
  -- Real member's email — the actual join key (see
  -- getApprovedClubMembers in mockMembershipStore.js). member_name is
  -- kept only for display; matching by freeform typed names caused real
  -- mismatches (e.g. roster "Isha" vs. ExCom-registered "Isha Karn"
  -- never matching, showing conflicting Active/Inactive on different
  -- dashboards for the same person).
  email text unique,
  payment_status text not null default 'pending' check (payment_status in ('paid','pending','overdue')),
  membership_start date,
  membership_end date,
  -- Which standard 6-month term the member's active window belongs to
  -- (e.g. "Oct 2025-Feb 2026"), independent of membership_start/end —
  -- lets the Treasurer set a partial window (joined/left mid-cycle)
  -- while the UI still bounds editing to that cycle's dates. Null means
  -- a fully custom range not tied to any standard term.
  cycle_label text,
  updated_at timestamptz not null default now()
);

alter table member_renewals enable row level security;

drop policy if exists "member_renewals authenticated select" on member_renewals;
create policy "member_renewals authenticated select" on member_renewals
  for select to authenticated using (true);
drop policy if exists "member_renewals treasurer or president write" on member_renewals;
create policy "member_renewals treasurer or president write" on member_renewals
  for all to authenticated
  using (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('Treasurer', 'Ass. Treasurer')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

grant select, insert, update on member_renewals to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Real photo uploads (VPPR) — was base64-in-localStorage before (a
-- per-browser prototype, not real hosting; also capped by localStorage's
-- ~5-10MB quota). First real use of Supabase Storage in this app.
insert into storage.buckets (id, name, public)
values ('club-photos', 'club-photos', true)
on conflict (id) do nothing;

drop policy if exists "club-photos public read" on storage.objects;
create policy "club-photos public read" on storage.objects
  for select using (bucket_id = 'club-photos');

drop policy if exists "club-photos vppr or president write" on storage.objects;
create policy "club-photos vppr or president write" on storage.objects
  for all to authenticated
  using (
    bucket_id = 'club-photos'
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPPR', 'Ass. VPPR')
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
      )
    )
  )
  with check (bucket_id = 'club-photos');

-- Public club-page photos, section-targeted (hero/gallery/story/
-- achievements) — replaces the picsum.photos placeholders on the public
-- Club Home page once the VPPR uploads real ones.
create table if not exists club_page_photos (
  id bigint generated always as identity primary key,
  section text not null check (section in ('hero','gallery','story','achievements')),
  url text not null,
  uploaded_at timestamptz not null default now()
);

-- Real profile photo + bio for a current or past ExCom member, keyed by
-- the same slugified id data/excom.js already generates.
create table if not exists excom_profiles (
  id bigint generated always as identity primary key,
  member_key text not null unique,
  photo_url text,
  bio text,
  updated_at timestamptz not null default now()
);

-- Per-meeting photos/certificates — was a disconnected localStorage blob
-- (mockPhotoMemoriesStore.js); moved onto the real meetings shell, same
-- "one JSONB-bearing row per meeting" pattern as `agendas`.
create table if not exists meeting_photos (
  id bigint generated always as identity primary key,
  meeting_id bigint not null unique references meetings(id) on delete cascade,
  theme text,
  poster_url text,
  posters jsonb not null default '[]'::jsonb,
  photos jsonb not null default '[]'::jsonb,
  certificates jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- Additive, for installs where meeting_photos already existed before
-- the poster feature. posters (plural, jsonb array — same [{id,url}]
-- shape as `photos`) replaces the original single poster_url column;
-- this migrates any already-uploaded single poster into the new array
-- rather than losing it.
alter table meeting_photos add column if not exists poster_url text;
alter table meeting_photos add column if not exists posters jsonb not null default '[]'::jsonb;
update meeting_photos
set posters = jsonb_build_array(jsonb_build_object('id', gen_random_uuid()::text, 'url', poster_url))
where poster_url is not null and posters = '[]'::jsonb;

alter table club_page_photos enable row level security;
alter table excom_profiles enable row level security;
alter table meeting_photos enable row level security;

-- club_page_photos / excom_profiles are read by the public, logged-out
-- Club Home page — select is open to everyone, not just authenticated
-- (same reasoning as the public `clubs` select policy).
drop policy if exists "club_page_photos public select" on club_page_photos;
create policy "club_page_photos public select" on club_page_photos
  for select using (true);
drop policy if exists "club_page_photos vppr or president write" on club_page_photos;
create policy "club_page_photos vppr or president write" on club_page_photos
  for all to authenticated
  using (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPPR', 'Ass. VPPR')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

drop policy if exists "excom_profiles public select" on excom_profiles;
create policy "excom_profiles public select" on excom_profiles
  for select using (true);
drop policy if exists "excom_profiles vppr or president write" on excom_profiles;
create policy "excom_profiles vppr or president write" on excom_profiles
  for all to authenticated
  using (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPPR', 'Ass. VPPR')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

-- meeting_photos is member-only content (like meetings/agendas), not public.
drop policy if exists "meeting_photos authenticated select" on meeting_photos;
create policy "meeting_photos authenticated select" on meeting_photos
  for select to authenticated using (true);
drop policy if exists "meeting_photos vppr or president write" on meeting_photos;
create policy "meeting_photos vppr or president write" on meeting_photos
  for all to authenticated
  using (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPPR', 'Ass. VPPR')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

grant select on club_page_photos to anon;
grant select on excom_profiles to anon;
grant select, insert, update, delete on club_page_photos to authenticated;
grant select, insert, update, delete on excom_profiles to authenticated;
grant select, insert, update, delete on meeting_photos to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- VPPR-authored "Our Story" / "Achievements" content blocks (photo +
-- title + text, repeatable) — replaces the static sample text those
-- sections used to show. Same shape for both sections, reused rather
-- than two near-identical tables.
create table if not exists club_content_blocks (
  id bigint generated always as identity primary key,
  section text not null check (section in ('story','achievements')),
  photo_url text, -- legacy, superseded by photo_urls (kept, unused)
  -- Multiple photos per block, [{id, url}] — same shape as
  -- meeting_photos.posters/photos below.
  photo_urls jsonb not null default '[]'::jsonb,
  title text not null,
  content text,
  created_at timestamptz not null default now()
);

alter table club_content_blocks enable row level security;

drop policy if exists "club_content_blocks public select" on club_content_blocks;
create policy "club_content_blocks public select" on club_content_blocks
  for select using (true);
drop policy if exists "club_content_blocks vppr or president write" on club_content_blocks;
create policy "club_content_blocks vppr or president write" on club_content_blocks
  for all to authenticated
  using (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPPR', 'Ass. VPPR')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

grant select on club_content_blocks to anon;
grant select, insert, update, delete on club_content_blocks to authenticated;

-- ExCom profile photo positioning (fixes bad default center-crop on
-- circular avatars) + real contact info.
alter table excom_profiles add column if not exists photo_position text default '50% 50%';
alter table excom_profiles add column if not exists phone text;
alter table excom_profiles add column if not exists email text;
-- Zoom level (100 = fit-to-circle, no zoom), paired with photo_position
-- as the transform-origin so zooming stays centered on the chosen spot.
alter table excom_profiles add column if not exists photo_zoom numeric default 100;
-- VPPR-editable name override — src/data/excom.js's `name` field stays
-- the canonical "who's on the roster + their role" list, but the VPPR
-- can correct how a name displays (spelling, preferred name) without
-- touching that static file. Null means "use the roster name as-is".
alter table excom_profiles add column if not exists display_name text;

-- Real per-meeting attendance, taken by the Secretary. Replaces the
-- fully local/fake AttendancePage.jsx prototype. Feeds the VPE
-- auto-assign scoring algorithm (mockRosterStore.js) once a member has
-- rows here, blended with — not replacing — the static seeded
-- members.attendance_percentage baseline.
create table if not exists attendance (
  id bigint generated always as identity primary key,
  meeting_id bigint not null references meetings(id) on delete cascade,
  member_name text not null,
  present boolean not null default true,
  submitted_by_email text,
  updated_at timestamptz not null default now(),
  unique (meeting_id, member_name)
);

-- Same email-as-identity change as members above — attendance is keyed
-- by whoever the roster row actually is, not by the name string, so a
-- name collision or re-spelling can't merge/fragment two real people's
-- attendance record.
alter table attendance add column if not exists member_email text;
alter table attendance drop constraint if exists attendance_meeting_id_member_name_key;
alter table attendance drop constraint if exists attendance_meeting_id_member_email_key;
alter table attendance add constraint attendance_meeting_id_member_email_key unique (meeting_id, member_email);

alter table attendance enable row level security;

drop policy if exists "attendance authenticated select" on attendance;
create policy "attendance authenticated select" on attendance
  for select to authenticated using (true);

drop policy if exists "attendance secretary or president write" on attendance;
create policy "attendance secretary or president write" on attendance
  for all to authenticated
  using (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('Secretary', 'Ass. Secretary')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  )
  with check (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('Secretary', 'Ass. Secretary')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

grant select, insert, update on attendance to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Cancel/reschedule support. cancel_reason is optional context shown to
-- members alongside the cancelled notice; meeting_date itself doubles as
-- the reschedule target (no separate column needed — every other
-- meeting-scoped table is keyed by meeting_id, not date, so changing
-- this column moves everything tied to the meeting for free).
alter table meetings add column if not exists cancelled boolean not null default false;
alter table meetings add column if not exists cancel_reason text;

-- Real MOM (Minutes of Meeting) submissions — replaces mockMOMStore.js's
-- localStorage-only prototype (per-browser, invisible cross-device, and
-- unable to participate in the cancelled-meeting notice pattern the way
-- agendas/attendance/roles/photos already can). content stores the whole
-- MOM form object as-is, same jsonb-blob approach already used by
-- agendas.items.
create table if not exists moms (
  id bigint generated always as identity primary key,
  meeting_id bigint not null unique references meetings(id) on delete cascade,
  content jsonb not null default '{}'::jsonb,
  submitted_at timestamptz,
  submitted_by_email text
);

alter table moms enable row level security;

drop policy if exists "moms authenticated select" on moms;
create policy "moms authenticated select" on moms
  for select to authenticated using (true);

drop policy if exists "moms secretary or president write" on moms;
create policy "moms secretary or president write" on moms
  for all to authenticated
  using (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('Secretary', 'Ass. Secretary')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  )
  with check (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('Secretary', 'Ass. Secretary')
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

grant select, insert, update on moms to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- VPPR can add a meeting on the fly (e.g. backfilling real early-2026
-- meetings that predate the seeded July 1 start) without needing VPE.
-- Additive — coexists with "meetings vpe or president write" above,
-- which still owns update/delete (finalize/cancel/reschedule).
drop policy if exists "meetings vppr insert" on meetings;
create policy "meetings vppr insert" on meetings
  for insert to authenticated
  with check (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPPR', 'Ass. VPPR')
    )
  );

-- Lets VPPR fix a meeting's auto-assigned number by hand on the Meeting
-- Photos tab. Same additive shape as the insert policy above.
drop policy if exists "meetings vppr update" on meetings;
create policy "meetings vppr update" on meetings
  for update to authenticated
  using (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPPR', 'Ass. VPPR')
    )
  )
  with check (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPPR', 'Ass. VPPR')
    )
  );

-- Real SAA-built voting polls (was localStorage-only, mockPollStore.js,
-- and targeted a hardcoded fake meeting id that could never match a
-- real one). categories/answers are jsonb blobs, same pattern as
-- agendas.items and moms.content.
create table if not exists polls (
  id bigint generated always as identity primary key,
  meeting_id bigint not null unique references meetings(id) on delete cascade,
  categories jsonb not null default '[]'::jsonb,
  is_open boolean not null default false,
  released_at timestamptz,
  closed_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists poll_votes (
  id bigint generated always as identity primary key,
  poll_id bigint not null references polls(id) on delete cascade,
  voter_email text not null,
  answers jsonb not null default '{}'::jsonb,
  voted_at timestamptz not null default now(),
  unique (poll_id, voter_email)
);

alter table polls enable row level security;
alter table poll_votes enable row level security;

drop policy if exists "polls authenticated select" on polls;
create policy "polls authenticated select" on polls
  for select to authenticated using (true);
drop policy if exists "polls saa or president write" on polls;
create policy "polls saa or president write" on polls
  for all to authenticated
  using (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role = 'SAA'
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  )
  with check (
    exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role = 'SAA'
    )
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

drop policy if exists "poll_votes authenticated select" on poll_votes;
create policy "poll_votes authenticated select" on poll_votes
  for select to authenticated using (true);
drop policy if exists "poll_votes self insert" on poll_votes;
create policy "poll_votes self insert" on poll_votes
  for insert to authenticated
  with check (lower(voter_email) = lower(auth.jwt() ->> 'email'));
-- No update/delete policy on poll_votes -- a cast vote is immutable,
-- matching the existing "each member gets one vote per meeting" copy.

grant select, insert, update on polls to authenticated;
grant select, insert on poll_votes to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- ExCom points, Phase 1 (automatic/measurable scoring only — see
-- mockPointsStore.js). An event log, not a running total, so every
-- point is auditable and a monthly sum is just sum(points) filtered by
-- awarded_at — later phases (discretionary awards, the monthly poll)
-- insert into this same table with their own categories.
create table if not exists excom_points (
  id bigint generated always as identity primary key,
  role text not null,
  email text not null,
  meeting_id bigint references meetings(id) on delete set null,
  category text not null,
  points integer not null,
  awarded_at timestamptz not null default now(),
  note text,
  -- Who/what this point is *about*, when different from who earned it —
  -- e.g. the member being renewed for Treasurer's renewal categories.
  -- Used to dedupe "already scored this specific member this month"
  -- separately from the earner's own email, so repeated edits to the
  -- same member (a payment-status tweak, a date correction) don't each
  -- consume a slot in the monthly event cap.
  subject_email text
);

alter table excom_points enable row level security;

drop policy if exists "excom_points authenticated select" on excom_points;
create policy "excom_points authenticated select" on excom_points
  for select to authenticated using (true);

-- A point is always inserted by the same account that just performed the
-- action being scored (e.g. the Secretary's own MOM-submit call inserts
-- the Secretary's own point row), so email = the caller's JWT email
-- covers every real case; President-as-superuser included for
-- consistency with every other write policy in this file.
drop policy if exists "excom_points self role insert" on excom_points;
create policy "excom_points self role insert" on excom_points
  for insert to authenticated
  with check (
    lower(email) = lower(auth.jwt() ->> 'email')
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

grant select, insert on excom_points to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Member-level points (separate from excom_points, which is ExCom-officer
-- scoring only). Categories so far: role_decline (points.js's
-- getDeclinePenalty() + mockPointsStore.js's scoreRoleDecline(), for
-- declining a self-selected/auto-assigned meeting role) and
-- guest_attended/guest_converted (referral points, mockPointsStore.js's
-- awardReferralPoints(), from the VPM's New Member Approvals page).
-- Same event-log shape as excom_points for the same reason: auditable,
-- and a monthly total is just a filtered sum.
--
-- member_email is nullable: the real club roster (members table) was
-- seeded from the attendance sheet and has no email on file, so a
-- referral point for a roster member who hasn't signed in through the
-- app yet can only be recorded against their name, not an email —
-- same identity gap as deriveMyRoleId's name-fallback in
-- mockRolesStore.js. Such a row won't surface in that member's own
-- dashboard total until their real email is known, a known limitation,
-- not a bug.
create table if not exists member_points (
  id bigint generated always as identity primary key,
  member_email text,
  member_name text,
  meeting_id bigint references meetings(id) on delete set null,
  category text not null,
  points integer not null,
  awarded_at timestamptz not null default now(),
  note text
);

alter table member_points alter column member_email drop not null;
alter table member_points enable row level security;

drop policy if exists "member_points authenticated select" on member_points;
create policy "member_points authenticated select" on member_points
  for select to authenticated using (true);

-- Self/President covers a member's own action (declining their own
-- role). VPM is added separately: the VPM's New Member Approvals page
-- awards referral points to *other* members (a guest's referrer) and a
-- bonus to the VPM's own email in the same action — neither of those
-- rows has member_email = the VPM's own JWT email, so without this
-- clause the referral-points feature couldn't write anything at all.
drop policy if exists "member_points self or president insert" on member_points;
create policy "member_points self or president insert" on member_points
  for insert to authenticated
  with check (
    lower(member_email) = lower(auth.jwt() ->> 'email')
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
    or exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPM', 'Ass. VPM')
    )
  );

grant select, insert on member_points to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- service_role grants for the auto-assign-cutoff Edge Function
-- (supabase/functions/auto-assign-cutoff). service_role bypasses RLS by
-- role attribute, but it still needs its own table-level grants, same
-- as every "authenticated" grant above — bypassing RLS doesn't imply
-- bypassing GRANT/REVOKE, they're separate Postgres permission layers.
grant select, update on meetings to service_role;
grant select, update on meeting_role_assignments to service_role;
grant select on members to service_role;
grant select, insert on role_history to service_role;
grant select on attendance to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Anonymous feedback (was localStorage-only, mockFeedbackStore.js) — a
-- member submitting feedback on their own device was invisible to the
-- President signed in on theirs, same cross-device gap every other
-- localStorage-only system in this app had before being moved here.
-- author_email is stored so a member can see their own past
-- submissions, but the President-facing inbox must never display it —
-- that's enforced client-side (FeedbackInboxPage.jsx never reads or
-- renders it), same trust model the original implementation already
-- used; RLS here only controls who can query rows at all, not which
-- columns of an authorized row they render.
create table if not exists feedback (
  id bigint generated always as identity primary key,
  subject text not null,
  message text not null,
  author_email text not null,
  submitted_at timestamptz not null default now(),
  read boolean not null default false,
  resolved boolean not null default false,
  president_note text not null default ''
);

alter table feedback enable row level security;

-- A member can read back their own submissions (My Past Submissions);
-- the President can read every submission (the Inbox).
drop policy if exists "feedback self or president select" on feedback;
create policy "feedback self or president select" on feedback
  for select to authenticated
  using (
    lower(author_email) = lower(auth.jwt() ->> 'email')
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

drop policy if exists "feedback self insert" on feedback;
create policy "feedback self insert" on feedback
  for insert to authenticated
  with check (lower(author_email) = lower(auth.jwt() ->> 'email'));

-- Only the President marks things read/resolved or leaves a private
-- note — a member's own past submissions are read-only to them.
drop policy if exists "feedback president update" on feedback;
create policy "feedback president update" on feedback
  for update to authenticated
  using (
    exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

grant select, insert, update on feedback to authenticated;

-- Cross-device, per-recipient notifications for role events — separate
-- from the VPE's local "Notifications Log" on Role Management (that one
-- is a localStorage action journal, only ever visible in the browser
-- that performed the action, so a member declining a role on their own
-- phone never reached the VPE's laptop at all). Used first for: a
-- member declining a role the VPE assigned them notifies that VPE, for
-- real, on whatever device they next open Role Management on.
create table if not exists role_notifications (
  id bigint generated always as identity primary key,
  recipient_email text not null,
  message text not null,
  meeting_id bigint references meetings(id) on delete set null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

alter table role_notifications enable row level security;

drop policy if exists "role_notifications recipient select" on role_notifications;
create policy "role_notifications recipient select" on role_notifications
  for select to authenticated
  using (
    lower(recipient_email) = lower(auth.jwt() ->> 'email')
    or exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
    )
  );

-- Insert isn't restricted to "the recipient" (it never is — you're
-- notifying someone else about your own action), same trust posture as
-- every other action-triggered insert in this schema.
drop policy if exists "role_notifications authenticated insert" on role_notifications;
create policy "role_notifications authenticated insert" on role_notifications
  for insert to authenticated
  with check (true);

drop policy if exists "role_notifications recipient update" on role_notifications;
create policy "role_notifications recipient update" on role_notifications
  for update to authenticated
  using (lower(recipient_email) = lower(auth.jwt() ->> 'email'));

grant select, insert, update on role_notifications to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- =====================================================================
-- Multi-club support, Phase 1 — every table gets a club_id, scoped to
-- whichever club the signed-in account belongs to (current_club_id()).
-- Toasty was single-tenant until now: every RLS policy above checked
-- "is this person a President/VPE/etc of *any* approved club," never
-- *which* club, so a second club's data would have shown up mixed in
-- with the first everywhere. This phase is DB-only and additive/
-- backfill-safe (nullable add -> backfill existing rows to the one real
-- club -> set not null, same pattern already used elsewhere in this
-- file) — it doesn't change app behavior for the one real club that
-- exists today. Phase 2 (application code) and Phase 3 (onboarding a
-- second club) are tracked separately, not part of this file yet.
-- =====================================================================

alter table excom_appointments add column if not exists club_id text references clubs(id);
update excom_appointments set club_id = 'mahe-bengaluru-toastmasters-club' where club_id is null;
alter table excom_appointments alter column club_id set not null;
create index if not exists excom_appointments_club_id_idx on excom_appointments(club_id);

alter table member_signups add column if not exists club_id text references clubs(id);
update member_signups set club_id = 'mahe-bengaluru-toastmasters-club' where club_id is null;
alter table member_signups alter column club_id set not null;
create index if not exists member_signups_club_id_idx on member_signups(club_id);

alter table excom_applications add column if not exists club_id text references clubs(id);
update excom_applications set club_id = 'mahe-bengaluru-toastmasters-club' where club_id is null;
alter table excom_applications alter column club_id set not null;
create index if not exists excom_applications_club_id_idx on excom_applications(club_id);

alter table members add column if not exists club_id text references clubs(id);
update members set club_id = 'mahe-bengaluru-toastmasters-club' where club_id is null;
alter table members alter column club_id set not null;
create index if not exists members_club_id_idx on members(club_id);

alter table role_history add column if not exists club_id text references clubs(id);
update role_history set club_id = 'mahe-bengaluru-toastmasters-club' where club_id is null;
alter table role_history alter column club_id set not null;
create index if not exists role_history_club_id_idx on role_history(club_id);

alter table meetings add column if not exists club_id text references clubs(id);
update meetings set club_id = 'mahe-bengaluru-toastmasters-club' where club_id is null;
alter table meetings alter column club_id set not null;
create index if not exists meetings_club_id_idx on meetings(club_id);

alter table club_page_photos add column if not exists club_id text references clubs(id);
update club_page_photos set club_id = 'mahe-bengaluru-toastmasters-club' where club_id is null;
alter table club_page_photos alter column club_id set not null;
create index if not exists club_page_photos_club_id_idx on club_page_photos(club_id);

alter table excom_profiles add column if not exists club_id text references clubs(id);
update excom_profiles set club_id = 'mahe-bengaluru-toastmasters-club' where club_id is null;
alter table excom_profiles alter column club_id set not null;
create index if not exists excom_profiles_club_id_idx on excom_profiles(club_id);

alter table club_content_blocks add column if not exists club_id text references clubs(id);
update club_content_blocks set club_id = 'mahe-bengaluru-toastmasters-club' where club_id is null;
alter table club_content_blocks alter column club_id set not null;
create index if not exists club_content_blocks_club_id_idx on club_content_blocks(club_id);

alter table member_renewals add column if not exists club_id text references clubs(id);
update member_renewals set club_id = 'mahe-bengaluru-toastmasters-club' where club_id is null;
alter table member_renewals alter column club_id set not null;
create index if not exists member_renewals_club_id_idx on member_renewals(club_id);

alter table feedback add column if not exists club_id text references clubs(id);
update feedback set club_id = 'mahe-bengaluru-toastmasters-club' where club_id is null;
alter table feedback alter column club_id set not null;
create index if not exists feedback_club_id_idx on feedback(club_id);

alter table role_notifications add column if not exists club_id text references clubs(id);
update role_notifications set club_id = 'mahe-bengaluru-toastmasters-club' where club_id is null;
alter table role_notifications alter column club_id set not null;
create index if not exists role_notifications_club_id_idx on role_notifications(club_id);

alter table excom_points add column if not exists club_id text references clubs(id);
update excom_points set club_id = 'mahe-bengaluru-toastmasters-club' where club_id is null;
alter table excom_points alter column club_id set not null;
create index if not exists excom_points_club_id_idx on excom_points(club_id);

alter table member_points add column if not exists club_id text references clubs(id);
update member_points set club_id = 'mahe-bengaluru-toastmasters-club' where club_id is null;
alter table member_points alter column club_id set not null;
create index if not exists member_points_club_id_idx on member_points(club_id);

-- Meeting-keyed tables — backfilled via join to meetings.club_id (must
-- run after meetings' own club_id above is populated).
alter table meeting_role_assignments add column if not exists club_id text references clubs(id);
update meeting_role_assignments mra set club_id = m.club_id
  from meetings m where mra.meeting_id = m.id and mra.club_id is null;
alter table meeting_role_assignments alter column club_id set not null;
create index if not exists meeting_role_assignments_club_id_idx on meeting_role_assignments(club_id);

alter table agendas add column if not exists club_id text references clubs(id);
update agendas a set club_id = m.club_id
  from meetings m where a.meeting_id = m.id and a.club_id is null;
alter table agendas alter column club_id set not null;
create index if not exists agendas_club_id_idx on agendas(club_id);

alter table meeting_photos add column if not exists club_id text references clubs(id);
update meeting_photos mp set club_id = m.club_id
  from meetings m where mp.meeting_id = m.id and mp.club_id is null;
alter table meeting_photos alter column club_id set not null;
create index if not exists meeting_photos_club_id_idx on meeting_photos(club_id);

alter table attendance add column if not exists club_id text references clubs(id);
update attendance a set club_id = m.club_id
  from meetings m where a.meeting_id = m.id and a.club_id is null;
alter table attendance alter column club_id set not null;
create index if not exists attendance_club_id_idx on attendance(club_id);

alter table moms add column if not exists club_id text references clubs(id);
update moms mo set club_id = m.club_id
  from meetings m where mo.meeting_id = m.id and mo.club_id is null;
alter table moms alter column club_id set not null;
create index if not exists moms_club_id_idx on moms(club_id);

alter table polls add column if not exists club_id text references clubs(id);
update polls p set club_id = m.club_id
  from meetings m where p.meeting_id = m.id and p.club_id is null;
alter table polls alter column club_id set not null;
create index if not exists polls_club_id_idx on polls(club_id);

-- Poll-keyed table — backfilled via join to polls.club_id.
alter table poll_votes add column if not exists club_id text references clubs(id);
update poll_votes pv set club_id = p.club_id
  from polls p where pv.poll_id = p.id and pv.club_id is null;
alter table poll_votes alter column club_id set not null;
create index if not exists poll_votes_club_id_idx on poll_votes(club_id);

-- A club's president_email must be unique among approved clubs — without
-- this, current_club_id() below would be ambiguous the moment a second
-- approved club shares (or could share) a president's email.
create unique index if not exists clubs_president_email_unique
  on clubs (lower(president_email)) where status = 'approved';

-- Resolves the signed-in caller's own club from their JWT email, in
-- priority order: approved president, then ExCom appointment, then
-- member signup. security definer is required, not optional — without
-- it, this function's own internal lookups against excom_appointments/
-- member_signups would themselves be subject to the very club-scoped
-- RLS it's trying to resolve, producing a circular/empty result.
create or replace function current_club_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select id from clubs
       where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved' limit 1),
    (select club_id from excom_appointments
       where lower(email) = lower(auth.jwt() ->> 'email') order by appointed_at desc limit 1),
    (select club_id from member_signups
       where lower(email) = lower(auth.jwt() ->> 'email') limit 1)
  );
$$;

grant execute on function current_club_id() to authenticated;

-- Rewrite every RLS policy above to also scope by club_id. Each policy
-- name matches its original definition earlier in this file exactly
-- (drop + recreate) — this is a clean, idempotent re-application of the
-- same access rules, just with a club_id check layered in. Public
-- marketing-content policies (club_page_photos/excom_profiles/
-- club_content_blocks select, and clubs/president_verifications
-- entirely) are untouched — an anonymous visitor browsing /club/:clubId
-- has no current_club_id() to check against; picking the right club
-- there is the client's job (a Phase 2 concern), not RLS's.

drop policy if exists "excom authenticated select" on excom_appointments;
create policy "excom authenticated select" on excom_appointments
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "excom president insert" on excom_appointments;
create policy "excom president insert" on excom_appointments
  for insert to authenticated
  with check (
    lower(auth.jwt() ->> 'email') = lower(appointed_by_email)
    and club_id = current_club_id()
  );

drop policy if exists "excom president delete" on excom_appointments;
create policy "excom president delete" on excom_appointments
  for delete to authenticated
  using (
    lower(auth.jwt() ->> 'email') = lower(appointed_by_email)
    and club_id = current_club_id()
  );

drop policy if exists "signups authenticated select" on member_signups;
create policy "signups authenticated select" on member_signups
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "signups self insert" on member_signups;
create policy "signups self insert" on member_signups
  for insert to authenticated
  with check (
    lower(auth.jwt() ->> 'email') = lower(email)
    and status = 'pending'
    and club_id = current_club_id()
  );

drop policy if exists "signups vpm or president preregister insert" on member_signups;
create policy "signups vpm or president preregister insert" on member_signups
  for insert to authenticated
  with check (
    status = 'approved'
    and club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPM', 'Ass. VPM')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "signups vpm or president update" on member_signups;
create policy "signups vpm or president update" on member_signups
  for update to authenticated
  using (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPM', 'Ass. VPM')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "excom_applications authenticated select" on excom_applications;
create policy "excom_applications authenticated select" on excom_applications
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "excom_applications self insert" on excom_applications;
create policy "excom_applications self insert" on excom_applications
  for insert to authenticated
  with check (
    lower(auth.jwt() ->> 'email') = lower(email)
    and status = 'pending'
    and club_id = current_club_id()
  );

drop policy if exists "excom_applications president decide" on excom_applications;
create policy "excom_applications president decide" on excom_applications
  for update to authenticated
  using (
    club_id = current_club_id()
    and exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email')
        and status = 'approved'
        and id = current_club_id()
    )
  );

drop policy if exists "members authenticated select" on members;
create policy "members authenticated select" on members
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "members vpe, treasurer, or president write" on members;
create policy "members vpe, treasurer, or president write" on members
  for all to authenticated
  using (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPE', 'Ass. VPE', 'Treasurer', 'Ass. Treasurer')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "role_history authenticated select" on role_history;
create policy "role_history authenticated select" on role_history
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "role_history vpe or president insert" on role_history;
create policy "role_history vpe or president insert" on role_history
  for insert to authenticated
  with check (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPE', 'Ass. VPE')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "meetings authenticated select" on meetings;
create policy "meetings authenticated select" on meetings
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "meetings vpe or president write" on meetings;
create policy "meetings vpe or president write" on meetings
  for all to authenticated
  using (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPE', 'Ass. VPE')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "meetings vppr insert" on meetings;
create policy "meetings vppr insert" on meetings
  for insert to authenticated
  with check (
    club_id = current_club_id()
    and exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email')
        and role in ('VPPR', 'Ass. VPPR')
        and club_id = current_club_id()
    )
  );

drop policy if exists "meetings vppr update" on meetings;
create policy "meetings vppr update" on meetings
  for update to authenticated
  using (
    club_id = current_club_id()
    and exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email')
        and role in ('VPPR', 'Ass. VPPR')
        and club_id = current_club_id()
    )
  )
  with check (
    club_id = current_club_id()
    and exists (
      select 1 from excom_appointments
      where lower(email) = lower(auth.jwt() ->> 'email')
        and role in ('VPPR', 'Ass. VPPR')
        and club_id = current_club_id()
    )
  );

drop policy if exists "assignments authenticated select" on meeting_role_assignments;
create policy "assignments authenticated select" on meeting_role_assignments
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "assignments vpe or president insert" on meeting_role_assignments;
create policy "assignments vpe or president insert" on meeting_role_assignments
  for insert to authenticated
  with check (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPE', 'Ass. VPE')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "assignments update" on meeting_role_assignments;
create policy "assignments update" on meeting_role_assignments
  for update to authenticated
  using (
    club_id = current_club_id()
    and (
      (status = 'open' and role_id not in ('po', 'saa'))
      or lower(taken_by_email) = lower(auth.jwt() ->> 'email')
      or (status = 'auto' and taken_by_email is null and role_id not in ('po', 'saa'))
      or exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPE', 'Ass. VPE')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  )
  with check (
    club_id = current_club_id()
    and (
      lower(taken_by_email) = lower(auth.jwt() ->> 'email')
      or (taken_by_email is null and role_id not in ('po', 'saa'))
      or exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPE', 'Ass. VPE')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "assignments vpe or president delete" on meeting_role_assignments;
create policy "assignments vpe or president delete" on meeting_role_assignments
  for delete to authenticated
  using (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPE', 'Ass. VPE')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "agendas authenticated select" on agendas;
create policy "agendas authenticated select" on agendas
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "agendas vpe or president write" on agendas;
create policy "agendas vpe or president write" on agendas
  for all to authenticated
  using (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPE', 'Ass. VPE')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "member_renewals authenticated select" on member_renewals;
create policy "member_renewals authenticated select" on member_renewals
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "member_renewals treasurer or president write" on member_renewals;
create policy "member_renewals treasurer or president write" on member_renewals
  for all to authenticated
  using (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('Treasurer', 'Ass. Treasurer')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "club_page_photos vppr or president write" on club_page_photos;
create policy "club_page_photos vppr or president write" on club_page_photos
  for all to authenticated
  using (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPPR', 'Ass. VPPR')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "excom_profiles vppr or president write" on excom_profiles;
create policy "excom_profiles vppr or president write" on excom_profiles
  for all to authenticated
  using (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPPR', 'Ass. VPPR')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "club_content_blocks vppr or president write" on club_content_blocks;
create policy "club_content_blocks vppr or president write" on club_content_blocks
  for all to authenticated
  using (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPPR', 'Ass. VPPR')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "meeting_photos authenticated select" on meeting_photos;
create policy "meeting_photos authenticated select" on meeting_photos
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "meeting_photos vppr or president write" on meeting_photos;
create policy "meeting_photos vppr or president write" on meeting_photos
  for all to authenticated
  using (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPPR', 'Ass. VPPR')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "attendance authenticated select" on attendance;
create policy "attendance authenticated select" on attendance
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "attendance secretary or president write" on attendance;
create policy "attendance secretary or president write" on attendance
  for all to authenticated
  using (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('Secretary', 'Ass. Secretary')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  )
  with check (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('Secretary', 'Ass. Secretary')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "moms authenticated select" on moms;
create policy "moms authenticated select" on moms
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "moms secretary or president write" on moms;
create policy "moms secretary or president write" on moms
  for all to authenticated
  using (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('Secretary', 'Ass. Secretary')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  )
  with check (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('Secretary', 'Ass. Secretary')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "polls authenticated select" on polls;
create policy "polls authenticated select" on polls
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "polls saa or president write" on polls;
create policy "polls saa or president write" on polls
  for all to authenticated
  using (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role = 'SAA'
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  )
  with check (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role = 'SAA'
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "poll_votes authenticated select" on poll_votes;
create policy "poll_votes authenticated select" on poll_votes
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "poll_votes self insert" on poll_votes;
create policy "poll_votes self insert" on poll_votes
  for insert to authenticated
  with check (
    lower(voter_email) = lower(auth.jwt() ->> 'email')
    and club_id = current_club_id()
  );

drop policy if exists "excom_points authenticated select" on excom_points;
create policy "excom_points authenticated select" on excom_points
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "excom_points self role insert" on excom_points;
create policy "excom_points self role insert" on excom_points
  for insert to authenticated
  with check (
    club_id = current_club_id()
    and (
      lower(email) = lower(auth.jwt() ->> 'email')
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "member_points authenticated select" on member_points;
create policy "member_points authenticated select" on member_points
  for select to authenticated using (club_id = current_club_id());

drop policy if exists "member_points self or president insert" on member_points;
create policy "member_points self or president insert" on member_points
  for insert to authenticated
  with check (
    club_id = current_club_id()
    and (
      lower(member_email) = lower(auth.jwt() ->> 'email')
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
      or exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPM', 'Ass. VPM')
          and club_id = current_club_id()
      )
    )
  );

drop policy if exists "feedback self or president select" on feedback;
create policy "feedback self or president select" on feedback
  for select to authenticated
  using (
    lower(author_email) = lower(auth.jwt() ->> 'email')
    or (
      club_id = current_club_id()
      and exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "feedback self insert" on feedback;
create policy "feedback self insert" on feedback
  for insert to authenticated
  with check (
    lower(author_email) = lower(auth.jwt() ->> 'email')
    and club_id = current_club_id()
  );

drop policy if exists "feedback president update" on feedback;
create policy "feedback president update" on feedback
  for update to authenticated
  using (
    club_id = current_club_id()
    and exists (
      select 1 from clubs
      where lower(president_email) = lower(auth.jwt() ->> 'email')
        and status = 'approved'
        and id = current_club_id()
    )
  );

drop policy if exists "role_notifications recipient select" on role_notifications;
create policy "role_notifications recipient select" on role_notifications
  for select to authenticated
  using (
    lower(recipient_email) = lower(auth.jwt() ->> 'email')
    or (
      club_id = current_club_id()
      and exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  );

drop policy if exists "role_notifications authenticated insert" on role_notifications;
create policy "role_notifications authenticated insert" on role_notifications
  for insert to authenticated
  with check (club_id = current_club_id());

drop policy if exists "role_notifications recipient update" on role_notifications;
create policy "role_notifications recipient update" on role_notifications
  for update to authenticated
  using (lower(recipient_email) = lower(auth.jwt() ->> 'email'));

-- Phase 2 multi-tenancy: club-photos storage paths are now namespaced
-- as {clubId}/{folder}/{uuid}.jpg (src/lib/storage.js) instead of a flat
-- {folder}/{uuid}.jpg with no club segment. Existing objects uploaded
-- under the old flat layout keep working (public read is unconditional
-- on bucket_id, and nothing deletes/moves them) — this only tightens the
-- write policy so a new upload's own path prefix must match the
-- uploader's current_club_id(), the same way every other table's
-- `with check` does. storage.foldername(name) splits "a/b/c.jpg" into
-- {'a','b'}, so [1] is the first path segment.
drop policy if exists "club-photos vppr or president write" on storage.objects;
create policy "club-photos vppr or president write" on storage.objects
  for all to authenticated
  using (
    bucket_id = 'club-photos'
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email') and role in ('VPPR', 'Ass. VPPR')
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
      )
    )
  )
  with check (
    bucket_id = 'club-photos'
    and (storage.foldername(name))[1] = current_club_id()
  );

-- VPPR-managed mentors list, shown on the public /mentors page. Was a
-- hardcoded static file (src/data/mentors.js) with no admin UI at all,
-- so it always stayed empty. Structured like excom_profiles (photo +
-- contact fields) but an open-ended, VPPR-added list rather than a
-- fixed set of known member_keys, so it gets its own add/remove rows
-- instead of upserting against a fixed key.
create table if not exists club_mentors (
  id bigint generated always as identity primary key,
  club_id text not null references clubs(id),
  name text not null,
  achievements text,
  club_name text,
  experience text,
  photo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists club_mentors_club_id_idx on club_mentors(club_id);

-- organization/email/phone were part of the original design but dropped
-- before any real mentor data existed — the mentor cards only need
-- name/achievements/home club/experience/photo.
alter table club_mentors drop column if exists organization;
alter table club_mentors drop column if exists email;
alter table club_mentors drop column if exists phone;

-- designation (a short title like "Distinguished Toastmaster") was
-- replaced with a free-text "what have they achieved in Toastmasters"
-- field — a mentor's accomplishments matter more here than a title.
-- Guarded (unlike a plain rename) so this is a no-op on a fresh install,
-- where the table above is already created with `achievements` and no
-- `designation` column exists to rename.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_name = 'club_mentors' and column_name = 'designation'
  ) then
    alter table club_mentors rename column designation to achievements;
  end if;
end $$;

alter table club_mentors enable row level security;

-- Public, logged-out /mentors page reads this — same reasoning as the
-- club_page_photos/excom_profiles public-select policies above.
drop policy if exists "club_mentors public select" on club_mentors;
create policy "club_mentors public select" on club_mentors
  for select using (true);

drop policy if exists "club_mentors vppr or president write" on club_mentors;
create policy "club_mentors vppr or president write" on club_mentors
  for all to authenticated
  using (
    club_id = current_club_id()
    and (
      exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPPR', 'Ass. VPPR')
          and club_id = current_club_id()
      )
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
    )
  )
  with check (club_id = current_club_id());

grant select on club_mentors to anon;
grant select, insert, update, delete on club_mentors to authenticated;

-- One person can preside over multiple clubs at once (e.g. a founder
-- running two chapters) — drop the earlier constraint that assumed
-- "one president email = one club", and give current_club_id() a way to
-- know *which* of a multi-president's clubs they're currently acting as.
drop index if exists clubs_president_email_unique;

-- Remembers which club a multi-club president (or, generically, anyone
-- affiliated with more than one club) last chose to act as — read by
-- current_club_id() below, written by the club-switcher UI
-- (switchActiveClub in mockAuth.js). One row per email; a person with
-- only one club never needs a row here at all, since current_club_id()
-- falls back to its original single-match resolution when there's
-- nothing stored (or nothing valid stored) for them.
create table if not exists user_active_club (
  email text primary key,
  club_id text not null references clubs(id),
  updated_at timestamptz not null default now()
);

alter table user_active_club enable row level security;

drop policy if exists "user_active_club own row" on user_active_club;
create policy "user_active_club own row" on user_active_club
  for all to authenticated
  using (email = lower(auth.jwt() ->> 'email'))
  with check (email = lower(auth.jwt() ->> 'email'));

grant select, insert, update on user_active_club to authenticated;

-- Resolves the signed-in caller's own *active* club. If they've picked
-- one (user_active_club) and it's actually one of theirs, honor that —
-- this is what makes a multi-club president's switcher work. Otherwise
-- falls back to the original priority order (approved president, then
-- ExCom appointment, then member signup), unchanged from before, so a
-- single-club person's resolution is identical to what it's always been.
-- `order by id` on the president branch (rather than `limit 1` with no
-- order) makes the no-selection-yet fallback deterministic once a
-- second club exists for the same president, instead of depending on
-- whatever order Postgres happens to return rows in.
create or replace function current_club_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select uac.club_id from user_active_club uac
       where uac.email = lower(auth.jwt() ->> 'email')
         and uac.club_id in (
           select id from clubs
             where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
           union
           select club_id from excom_appointments
             where lower(email) = lower(auth.jwt() ->> 'email')
           union
           select club_id from member_signups
             where lower(email) = lower(auth.jwt() ->> 'email')
         )),
    (select id from clubs
       where lower(president_email) = lower(auth.jwt() ->> 'email') and status = 'approved'
       order by id limit 1),
    (select club_id from excom_appointments
       where lower(email) = lower(auth.jwt() ->> 'email') order by appointed_at desc limit 1),
    (select club_id from member_signups
       where lower(email) = lower(auth.jwt() ->> 'email') limit 1)
  );
$$;

-- VPE-assigned mentor for a roster member — lets the VPE pair members up
-- with one of the club's real mentors (club_mentors, added earlier) from
-- a dedicated Assign Mentors page, instead of every member seeing the
-- same first mentor on their profile. on delete set null: removing a
-- mentor from club_mentors shouldn't fail or cascade-delete the member
-- row, just leave them unassigned again.
alter table members add column if not exists mentor_id bigint references club_mentors(id) on delete set null;
create index if not exists members_mentor_id_idx on members(mentor_id);

-- The Phase 2 auto-assign-cutoff rewrite (looping over every approved
-- club instead of one global "next meeting") added a `clubs` query that
-- was missed when the original service_role grants above were written —
-- service_role bypasses RLS but still needs the underlying SQL grant,
-- same as any other role. Confirmed live: every cron run since that
-- rewrite failed with "permission denied for table clubs" (visible in
-- net._http_response, not in cron.job_run_details — pg_net only
-- reports whether the HTTP call was dispatched, not what it returned).
grant select on clubs to service_role;

-- Member points, Phase 2: three new automatic categories for regular
-- members (meeting_attended, role_completed, role_self_selected — see
-- mockPointsStore.js). Two of these are inserted by someone other than
-- the member themselves (the Secretary crediting every attendee, the
-- VPE crediting every role-holder at finalize), which the existing
-- insert policy didn't allow — it only ever let a member insert their
-- own row (role_decline) or let VPM insert for a referred guest.
drop policy if exists "member_points self or president insert" on member_points;
create policy "member_points self or president insert" on member_points
  for insert to authenticated
  with check (
    club_id = current_club_id()
    and (
      lower(member_email) = lower(auth.jwt() ->> 'email')
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
      or exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('VPM', 'Ass. VPM', 'Secretary', 'Ass. Secretary', 'VPE', 'Ass. VPE')
          and club_id = current_club_id()
      )
    )
  );

-- President points, real source #1: Feedback Inbox responsiveness.
-- resolved_at lets us tell *when* a feedback item was marked resolved,
-- not just that it currently is — needed to score "within 48h of
-- submission" the same way MOM/attendance/photos already do for other
-- roles. Cleared back to null if a President un-resolves an item (see
-- toggleResolved in mockFeedbackStore.js), so re-resolving later scores
-- against the new resolve time, not a stale one.
alter table feedback add column if not exists resolved_at timestamptz;

-- President points, real source #2: presiding over the meeting.
-- ExCom points, real source: routine floor for VPM/Treasurer. Both are
-- inserted by someone other than the credited person — meeting_presided
-- is credited to the President but inserted by the VPE (from
-- finalizeMeeting), excom_attendance is credited to VPM/Treasurer but
-- inserted by the Secretary (from submitAttendance) — same gap the
-- member_points policy above already had, now fixed the same way for
-- excom_points: broaden the insert check to also allow whoever holds
-- Secretary/Ass. Secretary/VPE/Ass. VPE to insert on someone else's
-- behalf (see scorePresidentPresiding/scoreExcomAttendanceFloor in
-- mockPointsStore.js).
drop policy if exists "excom_points self role insert" on excom_points;
create policy "excom_points self role insert" on excom_points
  for insert to authenticated
  with check (
    club_id = current_club_id()
    and (
      lower(email) = lower(auth.jwt() ->> 'email')
      or exists (
        select 1 from clubs
        where lower(president_email) = lower(auth.jwt() ->> 'email')
          and status = 'approved'
          and id = current_club_id()
      )
      or exists (
        select 1 from excom_appointments
        where lower(email) = lower(auth.jwt() ->> 'email')
          and role in ('Secretary', 'Ass. Secretary', 'VPE', 'Ass. VPE')
          and club_id = current_club_id()
      )
    )
  );

-- Monthly awards history (Achievements page). Applied to production.
-- Monthly awards history: Best Toastmaster (member_points) and Best ExCom
-- (excom_points) per calendar month. Rows are written only by
-- record_monthly_awards() (security definer), never directly by clients,
-- so an award can't be forged from the browser. A month is recorded once
-- it has ended, or on its last day (matching the dashboard announcement).
-- Ties store every tied person; re-running is a no-op (unique index).
create table if not exists monthly_awards (
  id bigint generated always as identity primary key,
  club_id text not null references clubs(id),
  month_start date not null,
  category text not null check (category in ('best_toastmaster', 'best_excom')),
  winner_email text not null,
  winner_name text not null,
  role text,
  points integer not null,
  created_at timestamptz not null default now(),
  unique (club_id, month_start, category, winner_email)
);

alter table monthly_awards enable row level security;
drop policy if exists "monthly_awards club select" on monthly_awards;
create policy "monthly_awards club select" on monthly_awards
  for select to authenticated using (club_id = current_club_id());
grant select on monthly_awards to authenticated;

create or replace function record_monthly_awards()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cid text := current_club_id();
begin
  if cid is null then return; end if;

  insert into monthly_awards (club_id, month_start, category, winner_email, winner_name, role, points)
  select cid, m, 'best_toastmaster', e, coalesce(n, e), null, p
  from (
    select m, e, n, p, rank() over (partition by m order by p desc) rk
    from (
      select date_trunc('month', awarded_at)::date as m,
             lower(member_email) as e,
             max(member_name) as n,
             sum(points)::int as p
      from member_points
      where club_id = cid and member_email is not null
      group by 1, 2
    ) s
    where (m + interval '1 month' - interval '1 day')::date <= current_date
  ) t
  where rk = 1 and p > 0
  on conflict do nothing;

  insert into monthly_awards (club_id, month_start, category, winner_email, winner_name, role, points)
  select cid, m, 'best_excom', e,
         coalesce(
           (select a.name from excom_appointments a where a.club_id = cid and lower(a.email) = e limit 1),
           (select c.president_name from clubs c where c.id = cid and lower(c.president_email) = e),
           e),
         r, p
  from (
    select m, e, r, p, rank() over (partition by m order by p desc) rk
    from (
      select date_trunc('month', awarded_at)::date as m,
             lower(email) as e,
             (array_agg(role order by points desc))[1] as r,
             sum(points)::int as p
      from excom_points
      where club_id = cid
      group by 1, 2
    ) s
    where (m + interval '1 month' - interval '1 day')::date <= current_date
  ) t
  where rk = 1 and p > 0
  on conflict do nothing;
end;
$$;

revoke all on function record_monthly_awards() from public;
grant execute on function record_monthly_awards() to authenticated;
notify pgrst, 'reload schema';

-- Security policy corrections applied on 2026-12-08.
-- Applied to Toasty on 2026-12-08. Safe to repeat; no application data changes.
begin;

alter policy "presidents anon insert" on public.president_verifications
  with check (status = 'pending');
alter policy "clubs anon insert" on public.clubs
  with check (status = 'pending');

-- Both existing-object access and new-object checks require an officer
-- in the selected club, and the object's path must belong to that club.
alter policy "club-photos vppr or president write" on storage.objects
  using (
    bucket_id = 'club-photos'
    and (storage.foldername(name))[1] = (select public.current_club_id())
    and (
      exists (select 1 from public.excom_appointments a
        where a.club_id = (select public.current_club_id())
          and lower(a.email) = lower((select auth.jwt()) ->> 'email')
          and a.role in ('VPPR', 'Ass. VPPR'))
      or exists (select 1 from public.clubs c
        where c.id = (select public.current_club_id())
          and lower(c.president_email) = lower((select auth.jwt()) ->> 'email')
          and c.status = 'approved')
    )
  )
  with check (
    bucket_id = 'club-photos'
    and (storage.foldername(name))[1] = (select public.current_club_id())
    and (
      exists (select 1 from public.excom_appointments a
        where a.club_id = (select public.current_club_id())
          and lower(a.email) = lower((select auth.jwt()) ->> 'email')
          and a.role in ('VPPR', 'Ass. VPPR'))
      or exists (select 1 from public.clubs c
        where c.id = (select public.current_club_id())
          and lower(c.president_email) = lower((select auth.jwt()) ->> 'email')
          and c.status = 'approved')
    )
  );

commit;

-- Public aggregate only: member rows remain protected by their existing RLS.
-- Run this standalone change before deploying the frontend that calls it.
create or replace function public.get_active_member_count(p_club_id text)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)
  from public.members m
  where m.club_id = p_club_id
    and m.is_active = true
    and m.is_test_account = false
    -- Match the roster's active rule, including active legacy memberships
    -- without an end date. Use India time consistently for public visitors.
    and (m.membership_end is null
         or m.membership_end >= (now() at time zone 'Asia/Kolkata')::date)
    and exists (
      select 1 from public.clubs c
      where c.id = p_club_id and c.status = 'approved'
    );
$$;

revoke all on function public.get_active_member_count(text) from public;
grant execute on function public.get_active_member_count(text) to anon, authenticated;

notify pgrst, 'reload schema';

-- Public schedule only; existing meeting/assignment row access stays restricted.
create or replace function public.get_visit_meetings(p_club_id text)
returns table (id bigint, meeting_date date)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.meeting_date
  from public.meetings m
  where m.club_id = p_club_id
    and m.cancelled = false
    and m.meeting_date > (now() at time zone 'Asia/Kolkata')::date
    and exists (
      select 1 from public.clubs c
      where c.id = p_club_id and c.status = 'approved'
    )
  order by m.meeting_date, m.id;
$$;

revoke all on function public.get_visit_meetings(text) from public;
grant execute on function public.get_visit_meetings(text) to anon, authenticated;

-- Apply before deploying the ExCom deductions and QR voting interface.
begin;

create table if not exists public.excom_point_deductions (
  id uuid primary key,
  club_id text not null references public.clubs(id),
  point_id bigint not null unique references public.excom_points(id),
  actor_id uuid not null,
  actor_email text not null,
  created_at timestamptz not null default now()
);
alter table public.excom_point_deductions enable row level security;
grant select on public.excom_point_deductions to authenticated;
drop policy if exists "club deduction history" on public.excom_point_deductions;
create policy "club deduction history" on public.excom_point_deductions
  for select to authenticated using (club_id = public.current_club_id());

-- Deductions must pass through the audited President-only function.
drop policy if exists "deductions require rpc" on public.excom_points;
create policy "deductions require rpc" on public.excom_points as restrictive
  for insert to authenticated with check (category <> 'president_deduction');

create or replace function public.deduct_excom_points(
  p_appointment_id bigint, p_points integer, p_reason text, p_request_id uuid
) returns bigint language plpgsql security definer set search_path = '' as $$
declare
  appointment public.excom_appointments%rowtype;
  cid text := public.current_club_id();
  actor text := lower(auth.jwt() ->> 'email');
  point_id bigint;
begin
  if auth.uid() is null or not exists (
    select 1 from public.clubs c where c.id = cid and c.status = 'approved'
      and lower(c.president_email) = actor
  ) then raise exception 'Only the club President can deduct ExCom points.'; end if;
  if p_points is null or p_points <= 0 or p_request_id is null
    or p_reason is null or length(btrim(p_reason)) not between 3 and 1000
  then raise exception 'Enter positive whole points and a reason (3–1000 characters).'; end if;
  -- Serialize retries of the same request so an uncertain network response cannot double-charge.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_id::text, 0));
  select d.point_id into point_id from public.excom_point_deductions d
    where d.id = p_request_id and d.club_id = cid and d.actor_id = auth.uid();
  if found then return point_id; end if;
  select * into appointment from public.excom_appointments a
    where a.id = p_appointment_id and a.club_id = cid for share;
  if not found then raise exception 'Choose an ExCom member from your club.'; end if;
  insert into public.excom_points(club_id, email, role, category, points, note)
    values(cid, lower(appointment.email), appointment.role, 'president_deduction', -p_points,
      btrim(p_reason) || ' (Deducted by President: ' || actor || ')') returning id into point_id;
  insert into public.excom_point_deductions(id, club_id, point_id, actor_id, actor_email)
    values(p_request_id, cid, point_id, auth.uid(), actor);
  return point_id;
end;
$$;
revoke all on function public.deduct_excom_points(bigint, integer, text, uuid) from public;
grant execute on function public.deduct_excom_points(bigint, integer, text, uuid) to authenticated;

alter table public.polls add column if not exists share_token uuid not null default gen_random_uuid();
create unique index if not exists polls_share_token_idx on public.polls(share_token);
alter table public.poll_votes add column if not exists voter_name text;

-- Signed-in voters and QR visitors share the ballot ledger and duplicate guard.
create or replace function public.guard_poll_vote()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.polls p join public.meetings m on m.id = p.meeting_id
    where p.id = new.poll_id and p.club_id = new.club_id and p.is_open
      and p.released_at is not null and not m.cancelled for share of p, m)
  then raise exception 'This poll is not open for voting.'; end if;
  new.voter_email := lower(btrim(new.voter_email));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.poll_id::text || ':' || new.voter_email, 0));
  if exists(select 1 from public.poll_votes v where v.poll_id = new.poll_id
    and lower(btrim(v.voter_email)) = new.voter_email)
  then raise exception 'This email has already voted in this poll.'; end if;
  return new;
end;
$$;
revoke all on function public.guard_poll_vote() from public;
drop trigger if exists guard_poll_vote on public.poll_votes;
create trigger guard_poll_vote before insert on public.poll_votes
  for each row execute function public.guard_poll_vote();

create or replace function public.get_public_poll(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'meetingLabel', m.label, 'clubName', c.name,
    'isOpen', p.is_open, 'categories', p.categories)
  from public.polls p join public.meetings m on m.id = p.meeting_id and m.club_id = p.club_id
  join public.clubs c on c.id = p.club_id
  where p.share_token = p_token and p.released_at is not null
    and not m.cancelled and c.status = 'approved';
$$;
revoke all on function public.get_public_poll(uuid) from public;
grant execute on function public.get_public_poll(uuid) to anon, authenticated;

create or replace function public.submit_public_poll(
  p_token uuid, p_name text, p_email text, p_answers jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  poll public.polls%rowtype;
  cat jsonb;
  email text := lower(btrim(p_email));
begin
  select p.* into poll from public.polls p
    join public.meetings m on m.id = p.meeting_id and m.club_id = p.club_id
    join public.clubs c on c.id = p.club_id
    where p.share_token = p_token and p.is_open and p.released_at is not null
      and not m.cancelled and c.status = 'approved' for share of p, m;
  if not found then raise exception 'This poll is not open for voting.'; end if;
  if p_name is null or length(btrim(p_name)) not between 1 and 120
    or email is null or length(email) > 254 or email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  then raise exception 'Enter your name and a valid email.'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'Select a candidate for every available category.';
  end if;
  if not exists(select 1 from jsonb_array_elements(poll.categories) c
    where jsonb_array_length(c->'candidates') > 0) then
    raise exception 'This poll has no candidates yet.';
  end if;
  for cat in select * from jsonb_array_elements(poll.categories) loop
    if jsonb_array_length(cat->'candidates') > 0 and
      (not (p_answers ? (cat->>'id')) or jsonb_typeof(p_answers->(cat->>'id')) <> 'string'
       or not ((cat->'candidates') ? (p_answers->>(cat->>'id')))) then
      raise exception 'A candidate changed. Reload the poll and choose again.';
    end if;
  end loop;
  if exists(select 1 from jsonb_object_keys(p_answers) k where not exists (
    select 1 from jsonb_array_elements(poll.categories) c
    where c->>'id' = k and jsonb_array_length(c->'candidates') > 0
  )) then raise exception 'Invalid voting category.'; end if;
  -- Also catch older signed-in votes whose emails were not normalized.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(poll.id::text || ':' || email, 0));
  if exists(select 1 from public.poll_votes v where v.poll_id = poll.id and lower(btrim(v.voter_email)) = email)
  then raise exception 'This email has already voted in this poll.'; end if;
  insert into public.poll_votes(poll_id, club_id, voter_email, voter_name, answers)
    values(poll.id, poll.club_id, email, btrim(p_name), p_answers);
end;
$$;
revoke all on function public.submit_public_poll(uuid, text, text, jsonb) from public;
grant execute on function public.submit_public_poll(uuid, text, text, jsonb) to anon, authenticated;
notify pgrst, 'reload schema';
commit;

-- Club-managed progress tracker. Does not submit awards to Toastmasters Base Camp.
begin;
create or replace function public.can_manage_pathways(p_club_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and p_club_id = public.current_club_id()
    and exists(select 1 from public.clubs c where c.id = p_club_id and c.status = 'approved'
      and (lower(c.president_email) = lower(auth.jwt()->>'email') or exists (
        select 1 from public.excom_appointments a where a.club_id = c.id
          and lower(a.email) = lower(auth.jwt()->>'email') and a.role in ('VPE','Ass. VPE'))));
$$;
create or replace function public.can_view_pathways(p_club_id text, p_member_id bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and p_club_id = public.current_club_id()
    and exists(select 1 from public.members m join public.clubs c on c.id = m.club_id
      where m.id = p_member_id and m.club_id = p_club_id and not m.is_test_account
        and c.status = 'approved' and (lower(m.email) = lower(auth.jwt()->>'email')
          or public.can_manage_pathways(p_club_id)));
$$;
revoke all on function public.can_manage_pathways(text) from public;
revoke all on function public.can_view_pathways(text,bigint) from public;
grant execute on function public.can_manage_pathways(text), public.can_view_pathways(text,bigint) to authenticated;

create table if not exists public.pathway_enrollments (
  id uuid primary key default gen_random_uuid(),
  club_id text not null references public.clubs(id),
  member_id bigint not null references public.members(id),
  path_name text not null check(length(btrim(path_name)) between 1 and 160),
  current_level integer not null default 1 check(current_level between 1 and 5),
  status text not null default 'in_progress' check(status in ('in_progress','on_hold','completed')),
  started_on date,
  completed_on date,
  notes text not null default '' check(length(notes) <= 2000),
  updated_by text not null,
  updated_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null default now(),
  check ((status = 'completed') = (completed_on is not null)),
  check(status <> 'completed' or current_level = 5),
  check(started_on is null or completed_on is null or completed_on >= started_on)
);
create index if not exists pathway_enrollments_member_idx on public.pathway_enrollments(club_id,member_id);
create table if not exists public.pathway_entries (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.pathway_enrollments(id),
  club_id text not null references public.clubs(id),
  member_id bigint not null references public.members(id),
  level integer not null check(level between 1 and 5),
  kind text not null check(kind in ('project','speech','meeting_role','education_presentation')),
  title text not null check(length(btrim(title)) between 1 and 200),
  project_name text not null default '' check(length(project_name) <= 200),
  status text not null default 'planned' check(status in ('planned','in_progress','completed')),
  completed_on date,
  meeting_id bigint references public.meetings(id),
  notes text not null default '' check(length(notes) <= 2000),
  updated_by text not null,
  updated_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null default now(),
  check((status = 'completed') = (completed_on is not null))
);
create index if not exists pathway_entries_enrollment_idx on public.pathway_entries(enrollment_id);
create table if not exists public.pathway_history (
  id uuid primary key default gen_random_uuid(),
  club_id text not null,
  member_id bigint not null,
  enrollment_id uuid not null references public.pathway_enrollments(id),
  entry_id uuid,
  changed_by text not null,
  changed_at timestamptz not null default clock_timestamp(),
  before_record jsonb,
  after_record jsonb not null
);
create index if not exists pathway_history_enrollment_idx on public.pathway_history(enrollment_id,changed_at desc);

create or replace function public.validate_pathway_record()
returns trigger language plpgsql security definer set search_path = '' as $$
declare parent public.pathway_enrollments%rowtype;
begin
  if not public.can_manage_pathways(new.club_id) then raise exception 'Only your club VPE or President can manage Pathways.'; end if;
  if not exists(select 1 from public.members m where m.id = new.member_id and m.club_id = new.club_id and not m.is_test_account)
    then raise exception 'Choose a real member of this club.'; end if;
  if tg_op = 'UPDATE' then
    if new.id <> old.id or new.club_id <> old.club_id or new.member_id <> old.member_id then
      raise exception 'A Pathways record cannot be transferred to another member or club.';
    end if;
    new.created_at := old.created_at;
  end if;
  if new.completed_on > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'A completion date cannot be in the future.';
  end if;
  if tg_table_name = 'pathway_entries' then
    if tg_op = 'UPDATE' and new.enrollment_id <> old.enrollment_id then
      raise exception 'A progress record cannot be moved to another path.';
    end if;
    select * into parent from public.pathway_enrollments p where p.id = new.enrollment_id;
    if not found or parent.club_id <> new.club_id or parent.member_id <> new.member_id then
      raise exception 'The path and member do not match.';
    end if;
    if new.meeting_id is not null and not exists(select 1 from public.meetings m where m.id = new.meeting_id and m.club_id = new.club_id)
      then raise exception 'Choose a meeting from this club.'; end if;
  end if;
  new.updated_by := lower(auth.jwt()->>'email');
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
create or replace function public.audit_pathway_record()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.pathway_history(club_id,member_id,enrollment_id,entry_id,changed_by,before_record,after_record)
    values(new.club_id,new.member_id,
      case when tg_table_name = 'pathway_enrollments' then new.id else (to_jsonb(new)->>'enrollment_id')::uuid end,
      case when tg_table_name = 'pathway_entries' then new.id else null end,
      new.updated_by, case when tg_op = 'UPDATE' then to_jsonb(old) else null end, to_jsonb(new));
  return new;
end;
$$;
revoke all on function public.validate_pathway_record(), public.audit_pathway_record() from public;

alter table public.pathway_enrollments enable row level security;
alter table public.pathway_entries enable row level security;
alter table public.pathway_history enable row level security;
grant select,insert,update on public.pathway_enrollments,public.pathway_entries to authenticated;
grant select on public.pathway_history to authenticated;
drop policy if exists "pathway enrollments read" on public.pathway_enrollments;
create policy "pathway enrollments read" on public.pathway_enrollments for select to authenticated
  using(public.can_view_pathways(club_id,member_id));
drop policy if exists "pathway enrollments insert" on public.pathway_enrollments;
create policy "pathway enrollments insert" on public.pathway_enrollments for insert to authenticated
  with check(public.can_manage_pathways(club_id));
drop policy if exists "pathway enrollments update" on public.pathway_enrollments;
create policy "pathway enrollments update" on public.pathway_enrollments for update to authenticated
  using(public.can_manage_pathways(club_id)) with check(public.can_manage_pathways(club_id));
drop policy if exists "pathway entries read" on public.pathway_entries;
create policy "pathway entries read" on public.pathway_entries for select to authenticated
  using(public.can_view_pathways(club_id,member_id));
drop policy if exists "pathway entries insert" on public.pathway_entries;
create policy "pathway entries insert" on public.pathway_entries for insert to authenticated
  with check(public.can_manage_pathways(club_id));
drop policy if exists "pathway entries update" on public.pathway_entries;
create policy "pathway entries update" on public.pathway_entries for update to authenticated
  using(public.can_manage_pathways(club_id)) with check(public.can_manage_pathways(club_id));
drop policy if exists "pathway history read" on public.pathway_history;
create policy "pathway history read" on public.pathway_history for select to authenticated
  using(public.can_view_pathways(club_id,member_id));
drop trigger if exists validate_pathway_enrollment on public.pathway_enrollments;
create trigger validate_pathway_enrollment before insert or update on public.pathway_enrollments
  for each row execute function public.validate_pathway_record();
drop trigger if exists validate_pathway_entry on public.pathway_entries;
create trigger validate_pathway_entry before insert or update on public.pathway_entries
  for each row execute function public.validate_pathway_record();
drop trigger if exists audit_pathway_enrollment on public.pathway_enrollments;
create trigger audit_pathway_enrollment after insert or update on public.pathway_enrollments
  for each row execute function public.audit_pathway_record();
drop trigger if exists audit_pathway_entry on public.pathway_entries;
create trigger audit_pathway_entry after insert or update on public.pathway_entries
  for each row execute function public.audit_pathway_record();
notify pgrst, 'reload schema';
commit;

-- Removes only the selected club member's path and associated progress/history.
begin;
create or replace function public.delete_pathway(p_id uuid, p_updated_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare target public.pathway_enrollments%rowtype;
begin
  if auth.uid() is null or not coalesce(public.can_manage_pathways(public.current_club_id()), false) then
    raise exception 'Only your club VPE or President can delete a path.';
  end if;
  select * into target from public.pathway_enrollments
    where id = p_id and club_id = public.current_club_id() for update;
  if not found then raise exception 'Path not found in your club. Reload the page.'; end if;
  if p_updated_at is null or target.updated_at <> p_updated_at then
    raise exception 'This path changed. Reload and review it before deleting.';
  end if;
  delete from public.pathway_entries where enrollment_id = target.id;
  delete from public.pathway_history where enrollment_id = target.id;
  delete from public.pathway_enrollments where id = target.id;
end;
$$;
revoke all on function public.delete_pathway(uuid,timestamptz) from public;
grant execute on function public.delete_pathway(uuid,timestamptz) to authenticated;
notify pgrst, 'reload schema';
commit;

begin;

-- Members can change only the details belonging to their current assignment.
create or replace function public.save_role_agenda_details(p_meeting_id bigint, p_role text, p_value text, p_meaning text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare m public.meetings%rowtype;
begin
  if auth.uid() is null or p_role not in ('tmod','grammarian') or p_role is null then
    raise exception 'Please sign in with the account assigned to this role.';
  end if;
  select * into m from public.meetings where id=p_meeting_id and club_id=public.current_club_id() for share;
  if not found or m.cancelled or not exists(select 1 from public.clubs where id=m.club_id and status='approved') then
    raise exception 'This meeting is unavailable.';
  end if;
  perform 1 from public.meeting_role_assignments
    where meeting_id=m.id and role_id=p_role and status in ('taken','auto')
      and lower(taken_by_email)=lower(auth.jwt()->>'email') for share;
  if not found then raise exception 'This role is no longer assigned to your account. Ask the VPE to check the assignment.'; end if;
  if nullif(btrim(p_value),'') is null or length(p_value)>200 or length(coalesce(p_meaning,''))>2000
    or (p_role='grammarian' and nullif(btrim(p_meaning),'') is null) then
    raise exception 'Enter a theme or word (up to 200 characters), and a meaning for the Word of the Day (up to 2000 characters).';
  end if;
  insert into public.agendas(meeting_id,club_id,theme,word_of_day,meaning)
    values(m.id,m.club_id,case when p_role='tmod' then btrim(p_value) else coalesce(m.theme,'') end,
      case when p_role='grammarian' then btrim(p_value) else '' end,
      case when p_role='grammarian' then btrim(p_meaning) else '' end)
    on conflict(meeting_id) do update set
      theme=case when p_role='tmod' then excluded.theme else agendas.theme end,
      word_of_day=case when p_role='grammarian' then excluded.word_of_day else agendas.word_of_day end,
      meaning=case when p_role='grammarian' then excluded.meaning else agendas.meaning end,
      updated_at=clock_timestamp();
end; $$;
revoke all on function public.save_role_agenda_details(bigint,text,text,text) from public;
grant execute on function public.save_role_agenda_details(bigint,text,text,text) to authenticated;

-- Keep existing agenda RLS. Merge only header fields the VPE actually changed,
-- so an unrelated row edit cannot overwrite a role holder's newer details.
create or replace function public.save_agenda_draft(p_row jsonb, p_original jsonb)
returns public.agendas language plpgsql security invoker set search_path = '' as $$
declare r public.agendas%rowtype; result public.agendas%rowtype;
begin
  r := jsonb_populate_record(null::public.agendas,p_row);
  insert into public.agendas(meeting_id,club_id,date_label,theme,word_of_day,meaning,venue,others,overall_start_time,overall_end_time,items,sent_at,sent_snapshot)
    values(r.meeting_id,r.club_id,r.date_label,r.theme,r.word_of_day,r.meaning,r.venue,r.others,r.overall_start_time,r.overall_end_time,r.items,r.sent_at,r.sent_snapshot)
    on conflict(meeting_id) do update set
      theme=case when p_original is null or r.theme is distinct from p_original->>'theme' then r.theme else agendas.theme end,
      word_of_day=case when p_original is null or r.word_of_day is distinct from p_original->>'wordOfDay' then r.word_of_day else agendas.word_of_day end,
      meaning=case when p_original is null or r.meaning is distinct from p_original->>'meaning' then r.meaning else agendas.meaning end,
      date_label=r.date_label,venue=r.venue,others=r.others,overall_start_time=r.overall_start_time,
      overall_end_time=r.overall_end_time,items=r.items,sent_at=r.sent_at,sent_snapshot=r.sent_snapshot,updated_at=clock_timestamp()
    returning * into result;
  return result;
end; $$;
revoke all on function public.save_agenda_draft(jsonb,jsonb) from public;
grant execute on function public.save_agenda_draft(jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
