import { getMyMeetingInvitations } from './meetingGuests.js'
// Real meetings + per-meeting role assignments (supabase/schema.sql:
// meetings, meeting_role_assignments — seeded once from the club's real
// meeting roster, see supabase/seed-meetings.sql). Read by the
// member-facing Role Selection page AND the VPE-facing Role Management
// page, so a manual override, auto-assign, or finalize on one side is
// reflected on the other — for real, across devices, since this is no
// longer localStorage.
//
// Function names are unchanged from the old localStorage-backed version.

import { getRoleDefinition, meetingRoleDefinitions, getDefaultMeetingRoleIds } from '../data/roleCatalog.js'
import { pushNotification } from './mockNotificationsStore.js'
import { getAccount, hasExcomRole } from './mockAuth.js'
import { ADD_SPEAKER_VALUE, numberedRole, pairAssignmentSnapshot, evaluatorManagedWithSpeaker, speakerPairNumbers } from './speakerPairs.js'
import { supabase } from './supabaseClient.js'
import { getClubConfigurations } from './clubConfigurations.js'
import { getUpcomingBookingMeetings } from './meetingBooking.js'
import { isUnfilledRole } from './points.js'
import { clubDate, clubDayEnd, clubTime } from './clubSchedule.js'
import {
  getMembers,
  getRoleHistory,
  getRosterStatusForEmail,
  isTestRosterAccount,
  recordRoleAssignment,
  scoreMemberForRole,
} from './mockRosterStore.js'
import { getAttendanceStatsByMember } from './mockAttendanceStore.js'
import {
  scoreManualRoleAssignment,
  scoreVpeFinalize,
  scoreRoleDecline,
  scoreRoleCompletions,
  scoreRoleSelfSelect,
  scorePresidingOfficer,
} from './mockPointsStore.js'
import { getEmailForRole } from './mockExcomRegistry.js'
import { getClubById } from './mockClubRegistry.js'
import { getAgenda } from './mockAgendaStore.js'
import { agendaRolloverTime } from './agendaDetails.js'

const LOG_KEY = 'toasty_role_notifications'
const MAX_LOG_ENTRIES = 25

// The Presiding Officer follows the President; SAA is a member-bookable role.
export const VPE_ONLY_ROLE_IDS = ['po']

async function resolveFixedRoleAssignee(roleId, clubId) {
  let assignee = null
  if (roleId === 'po') {
    const club = await getClubById(clubId)
    assignee = club?.presidentName ? { name: club.presidentName, email: club.presidentEmail } : null
  }
  if (assignee && await isTestRosterAccount(assignee.email, clubId)) return null
  return assignee
}

// Speaker/evaluator slots depend on real people committing to a specific
// speech, which often isn't locked in until much closer to the meeting
// than every other role — so finalizing shouldn't be blocked on these
// specifically, unlike every other role. Prefix-based (not a fixed
// speaker-1/2/3 list) so this still holds for any speaker/evaluator
// slot added via Role Management, not just the default 3 — e.g. a
// speech-marathon meeting with speaker-4 through speaker-6.
export function isOptionalForFinalize(roleId) {
  return roleId.startsWith('speaker-') || roleId.startsWith('evaluator-')
}

function logAction(message) {
  const entry = { id: crypto.randomUUID(), message, time: new Date().toISOString() }
  try {
    const raw = localStorage.getItem(LOG_KEY)
    const existing = raw ? JSON.parse(raw) : []
    localStorage.setItem(
      LOG_KEY,
      JSON.stringify([entry, ...existing].slice(0, MAX_LOG_ENTRIES)),
    )
  } catch {
    localStorage.setItem(LOG_KEY, JSON.stringify([entry]))
  }
}

export function getNotifications() {
  try {
    const raw = localStorage.getItem(LOG_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

// Real, cross-device notifications (role_notifications table) — unlike
// the local activity log above, these actually reach a recipient on a
// different device than the one that triggered them. Currently used for
// one thing: telling the VPE a member declined a role they were
// assigned. Best-effort — a failed insert shouldn't block the real
// action (the decline) that triggered it, only get logged.
async function pushRoleNotificationTo(email, message, meetingId) {
  const normalized = (email ?? '').trim().toLowerCase()
  if (!normalized) return
  const { error } = await supabase.from('role_notifications').insert({
    recipient_email: normalized,
    message,
    meeting_id: meetingId ?? null,
  })
  if (error) console.error('[mockRolesStore] pushRoleNotificationTo failed:', error.message)
}

export async function getRealNotificationsFor(email, clubId) {
  const normalized = (email ?? '').trim().toLowerCase()
  if (!normalized || !clubId) return { data: [], error: null }
  return supabase.from('role_notifications')
    .select('id,meeting_id,message,created_at,read')
    .eq('club_id', clubId)
    .eq('recipient_email', normalized)
    .order('created_at', { ascending: false })
    .limit(MAX_LOG_ENTRIES)
}

function roleName(roleId, roles) {
  return getRoleDefinition(roleId, speakerPairNumbers(Object.keys(roles)))?.name ?? roleId
}

// Resolve standard roles, dynamically numbered speaker/evaluator pairs, and
// custom roles. Pairs stay in numeric order even beyond the starter catalog.
export function getMeetingRoleEntries(meetingRoles) {
  return meetingRoleDefinitions(Object.keys(meetingRoles ?? {}))
}

function formatDateLabel(meetingDate) {
  if (!meetingDate) return ''
  return new Date(`${meetingDate}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  })
}

// No weekday, full month name, full year — used where the meeting number
// already gives context (e.g. "Meeting 1 — 4 March 2026" in Photo
// Memories) so the weekday would just be redundant clutter.
export function formatFullDate(meetingDate) {
  if (!meetingDate) return ''
  return new Date(`${meetingDate}T00:00:00`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

// Auto-assign at 9 AM two calendar days before the actual meeting date.
// Keep the client and scheduled function cutoff rules in sync.
function getAutoAssignCutoff(meetingDate) {
  if (!meetingDate) return null
  const cutoff = new Date(`${meetingDate}T00:00:00`)
  cutoff.setDate(cutoff.getDate() - 2)
  cutoff.setHours(9, 0, 0, 0)
  return cutoff
}

function formatCutoffLabel(cutoff) {
  if (!cutoff) return ''
  return cutoff.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

// Builds the { roleId: { status, takenBy } } shape every page
// expects — one entry per real meeting_role_assignments row, no more.
// Used to always synthesize every roleCatalog entry as 'open' regardless
// of whether a row backed it, which both hid a real bug (a role with no
// row silently failed every write — see createMeetingForDate) and made
// "this meeting doesn't have Table Topics" impossible to express: a role
// simply not being on a meeting is now itself the way to remove it (see
// addMeetingRole/removeMeetingRole below), not something the read side
// papers over.
function buildRolesObject(assignments) {
  const roles = {}
  for (const a of assignments) {
    roles[a.role_id] = {
      status: a.status,
      ...(a.taken_by_name ? { takenBy: a.taken_by_name } : {}),
      ...(a.taken_by_email ? { takenByEmail: a.taken_by_email } : {}),
      ...(a.is_override ? { isOverride: true } : {}),
    }
  }
  return roles
}

// "My roles" now matches the signed-in account's real email first (set on
// self-select, or a VPE override that provided one); falls back to
// matching by name for auto-assigned roles, since the real member roster
// (mockRosterStore.js) has no emails — a same-named duplicate could
// false-match here, a known limitation for a small pilot, not bulletproof.
// Returns every matching role, not just the first — a shortage of role
// players can mean the VPE genuinely gives one person two roles for the
// same meeting, and both need to show up as theirs in Roles.
function deriveMyRoleIds(assignments, account) {
  if (!account) return []
  return assignments
    .filter(
      (a) =>
        (a.taken_by_email && a.taken_by_email.toLowerCase() === account.email?.toLowerCase()) ||
        (!a.taken_by_email && a.taken_by_name === account.name),
    )
    .map((a) => a.role_id)
}

// No-catch-up, no-recursion fetch — the building block both the public
// getMeetings()/getMeeting() and the internal auto-assign catch-up (below)
// share, so the catch-up can read/write meeting data without looping back
// into getMeetings() and re-triggering itself.
async function fetchRawViews() {
  const account = getAccount()
  const clubId = account?.clubId
  const [meetings, assignments] = await Promise.all([
    supabase.from('meetings').select('*, clubs(timezone)').eq('club_id', clubId).order('meeting_date', { ascending: true }),
    supabase.from('meeting_role_assignments').select('*').eq('club_id', clubId),
  ])

  if (meetings.error || assignments.error) throw meetings.error || assignments.error
  return buildMeetingViews(meetings.data, assignments.data, account)
}

function buildMeetingViews(meetings, assignments, account) {
  return (meetings ?? []).map((m) => {
    const meetingAssignments = (assignments ?? []).filter((a) => a.meeting_id === m.id)
    // Measured against the END of the meeting's calendar day (23:59:59),
    // not its start — comparing to midnight made hoursUntilMeeting go
    // negative (and every "isPast"/"is this the next active meeting"
    // check derived from it, e.g. below and in the Agenda Editor) the
    // instant the meeting's own day began, hours before the meeting
    // itself happened. A VPE opening the Agenda Editor the morning of a
    // meeting to make last-minute changes found it already locked
    // read-only. Now it only flips negative the day *after* the meeting.
    //
    // Math.floor, not Math.round — right after midnight the raw diff is
    // a small negative fraction (e.g. -0.05h), and round() collapses
    // that to -0, which reads as "not past" (`-0 < 0` is false). That
    // left a meeting still showing as "today's meeting" for up to ~30
    // minutes into the next day before the rounding tipped over. floor()
    // always rounds toward -Infinity, so it goes negative the instant
    // midnight actually passes.
    const hoursUntilMeeting = m.meeting_date
      ? Math.floor((clubDayEnd(m.meeting_date, m.clubs?.timezone ?? 'UTC').getTime() - Date.now()) / 3600000)
      : null
    const autoAssignCutoff = getAutoAssignCutoff(m.meeting_date)

    return {
      id: m.id,
      clubId: m.club_id,
      label: m.label,
      date: m.meeting_date,
      dateLabel: formatDateLabel(m.meeting_date),
      time: m.time,
      timezone: m.clubs?.timezone ?? 'UTC',
      finalized: m.finalized,
      cancelled: m.cancelled,
      cancelReason: m.cancel_reason,
      hoursUntilMeeting,
      autoAssignCutoff,
      autoAssignCutoffLabel: formatCutoffLabel(autoAssignCutoff),
      pastCutoff: autoAssignCutoff ? Date.now() >= autoAssignCutoff.getTime() : true,
      roles: buildRolesObject(meetingAssignments),
      myRoleIds: deriveMyRoleIds(meetingAssignments, account),
    }
  })
}

async function getMeetingRaw(meetingId) {
  const views = await fetchRawViews()
  return views.find((m) => m.id === meetingId)
}

// Client catch-up for the cutoff two days before the meeting.
// The scheduled function also runs when nobody is online.
// Scoped to only ever the single next active meeting — members can
// self-select roles within the configured booking window, but auto-assign must never
// reach ahead into meeting #2 or #3 just because their own cutoff
// happens to have passed too (e.g. the VPE falling behind on finalizing
// meeting #1). Bounded to a recent window on top of that — otherwise a
// historical meeting VPPR backfills for photos (no role rows at all, so
// every role defaults to 'open', and its cutoff is always long past)
// could get swept in here too, turning one dashboard load into an
// auto-assign run across meetings never meant to have real roles.
const DUE_WINDOW_MS = 14 * 24 * 60 * 60 * 1000 // 14 days

async function runDueAutoAssignments(views) {
  const next = findNextActiveMeeting(views)
  const isDue =
    next &&
    !next.finalized &&
    next.pastCutoff &&
    next.autoAssignCutoff &&
    Date.now() - next.autoAssignCutoff.getTime() <= DUE_WINDOW_MS &&
    Object.values(next.roles).some((r) => r.status === 'open' && !r.isOverride)
  if (!isDue) return false
  await runAutoAssign(next.id, 'the 9 AM cutoff')
  return true
}

// Opportunistic fill for PO, same shape as the auto-assign catch-up
// above — no backend/cron, so this runs whenever a VPE/President's
// session fetches meetings. Only ever touches a slot that's still
// genuinely 'open' (never overwrites a VPE's deliberate Override for a
// real exception), and only on upcoming, non-cancelled, non-finalized
// meetings — never rewrites history on a past or already-locked-in
// meeting. Self-healing: if the President changes,
// every still-open slot on the next fetch picks up the new person.
async function fillFixedOfficerRoles(views) {
  const clubId = getAccount()?.clubId
  const upcoming = views.filter(
    (m) => !m.cancelled && !m.finalized && (m.hoursUntilMeeting ?? -1) >= 0,
  )
  let filledAny = false
  for (const roleId of VPE_ONLY_ROLE_IDS) {
    const openOnes = upcoming.filter((m) => m.roles[roleId]?.status === 'open' && !m.roles[roleId]?.isOverride)
    if (openOnes.length === 0) continue
    const assignee = await resolveFixedRoleAssignee(roleId, clubId)
    if (!assignee?.name) continue
    for (const meeting of openOnes) {
      const { error } = await supabase
        .from('meeting_role_assignments')
        .update({
          status: 'auto',
          taken_by_name: assignee.name,
          taken_by_email: assignee.email ?? null,
        })
        .eq('meeting_id', meeting.id)
        .eq('role_id', roleId)
        .eq('status', 'open')
        .eq('is_override', false)
      if (!error) filledAny = true
    }
  }
  return filledAny
}

async function withAgendaTiming(meetings) {
  const now = new Date()
  return Promise.all(meetings.map(async (meeting) => {
    if (meeting.cancelled || !meeting.date) return meeting
    const today = clubDate(meeting.timezone, now)
    const yesterday = clubDate(meeting.timezone, clubTime(today, meeting.timezone, -12 * 60))
    if (meeting.date !== today && meeting.date !== yesterday) return meeting
    // Use the existing authorized agenda read. A missing or inaccessible
    // agenda leaves the meeting available until the end of its local date.
    const agenda = await getAgenda(meeting.id).catch(() => null)
    return { ...meeting, agendaRolloverAt: agendaRolloverTime(meeting, agenda) }
  }))
}

export async function getMeetings({ includeAgendaTiming = false } = {}) {
  if (getAccount()?.clubId) {
    const { error } = await supabase.rpc('ensure_upcoming_club_meetings')
    if (error) throw new Error(error.message || 'Could not prepare the upcoming meeting schedule.')
  }
  let views = await fetchRawViews()
  // hasExcomRole('VPE') already covers President too (superuser rule).
  if (hasExcomRole('VPE')) {
    const ranAutoAssign = await runDueAutoAssignments(views)
    const filledOfficers = await fillFixedOfficerRoles(views)
    if (ranAutoAssign || filledOfficers) views = await fetchRawViews()
  }
  return includeAgendaTiming ? withAgendaTiming(views) : views
}

export async function getInvitedMeetings() {
  const invitations = await getMyMeetingInvitations()
  if (!invitations.length) return []
  const ids = invitations.map((invitation)=>invitation.meeting_id)
  const [meetingResult, roleResult] = await Promise.all([
    supabase.from('meetings').select('*,clubs(timezone)').in('id',ids).order('meeting_date'),
    supabase.from('meeting_role_assignments').select('*').in('meeting_id',ids),
  ])
  if (meetingResult.error || roleResult.error) throw meetingResult.error || roleResult.error
  return buildMeetingViews(meetingResult.data, roleResult.data, getAccount()).map((meeting)=>({...meeting,clubName:invitations.find((invitation)=>invitation.meeting_id===meeting.id)?.club_name}))
}

export async function getMeeting(meetingId) {
  const meetings = await getMeetings()
  return meetings.find((m) => m.id === meetingId)
}

export async function selectRole(meetingId, roleId) {
  if (VPE_ONLY_ROLE_IDS.includes(roleId)) {
    throw new Error('This role is assigned by the VPE, not self-selected.')
  }
  const account = getAccount()
  // The Role Selection page already disables the button for an inactive
  // member; this enforces it in the store too, so it isn't UI-only.
  const membership = await getRosterStatusForEmail(account?.email)
  if (!membership.isActive) {
    throw new Error('Your membership is inactive — contact the Treasurer to renew.')
  }
  const [meetings, configurations] = await Promise.all([
    getMeetings(), getClubConfigurations(account?.clubId),
  ])
  const meeting = meetings.find((candidate) => candidate.id === meetingId)
  if (!getUpcomingBookingMeetings(meetings, configurations.bookingMeetingCount, new Date(), configurations.timezone).some((candidate) => candidate.id === meetingId)) {
    throw new Error(`Booking is open for the next ${configurations.bookingMeetingCount} upcoming meetings only.`)
  }
  if (meeting.finalized) throw new Error('Roles for this meeting are finalized.')
  if (meeting.myRoleIds?.length) throw new Error('You already have a role for this meeting.')
  // .eq('status', 'open') + .select() aren't just belt-and-braces here —
  // without them a role someone else just claimed (or that RLS silently
  // refuses because it's no longer 'open') updates zero rows with NO
  // error at all: Postgres doesn't treat "your WHERE matched nothing" as
  // a failure, so the old code that didn't check the result looked
  // exactly like success while doing nothing (the real bug behind
  // "Select this Role does nothing, no console error").
  const { data, error } = await supabase
    .from('meeting_role_assignments')
    .update({ status: 'taken', taken_by_name: account?.name, taken_by_email: account?.email, is_override: false })
    .eq('meeting_id', meetingId)
    .eq('club_id', account?.clubId)
    .eq('role_id', roleId)
    .eq('status', 'open')
    .select()
  if (error) {
    console.error('[mockRolesStore] selectRole failed:', error.message)
    throw new Error(error.message || 'Could not select this role — please refresh and try again.')
  }
  if (!data || data.length === 0) {
    throw new Error('This role or the booking window changed — refresh and try again.')
  }
  logAction(`You self-selected ${roleName(roleId, meeting.roles)} for ${meeting.dateLabel}`)
  await scoreRoleSelfSelect(meeting, account)
}

// roleId is now explicit, not implicitly "whichever role is mine" — a
// person can hold more than one role for the same meeting (a shortage of
// role players can mean the VPE genuinely doubles someone up), so the
// caller has to say which of their roles this decline is for. Still
// verifies roleId is actually among the account's own roles for this
// meeting before touching anything.
export async function declineMyRole(meetingId, roleId) {
  const account = getAccount()
  const meeting = await getMeeting(meetingId)
  if (!roleId || !meeting?.myRoleIds?.includes(roleId)) return
  if (VPE_ONLY_ROLE_IDS.includes(roleId)) {
    throw new Error('This role is managed by the VPE — ask them to reassign it.')
  }

  const { data, error } = await supabase
    .from('meeting_role_assignments')
    .update({ status: 'open', taken_by_name: null, taken_by_email: null, accepted_at: null })
    .eq('meeting_id', meetingId)
    .eq('role_id', roleId)
    .select()
  if (error) {
    console.error('[mockRolesStore] declineMyRole failed:', error.message)
    throw new Error('Could not back out of this role — check your permissions and try again.')
  }
  if (!data || data.length === 0) {
    throw new Error('Could not find your role for this meeting — try refreshing.')
  }
  await scoreRoleDecline(meeting, account)
  logAction(`You declined ${roleName(roleId, meeting.roles)} for ${meeting.dateLabel}`)

  // Tell the VPE for real — the local log entry above only ever lands in
  // the declining member's own browser, never the VPE's.
  const vpeEmail = await getEmailForRole('VPE', account?.clubId)
  if (vpeEmail) {
    await pushRoleNotificationTo(
      vpeEmail,
      `${account?.name ?? 'A member'} declined their ${roleName(roleId, meeting.roles)} role for ${meeting.dateLabel}.`,
      meetingId,
    )
  }
}

// Status is always system-decided, never chosen by the VPE: a name
// means it's now auto-assigned (whether the system or the VPE put it
// there), no name means it's reopened. Only a member's own self-select
// (selectRole, above) ever produces 'taken'. is_override records which
// case it was — status alone can't tell a genuine algorithmic auto-assign
// apart from a VPE's deliberate pick or reopening, and the member-facing role list
// wants to show "Assigned by VPE" only for the latter.
export async function overrideRole(meetingId, roleId, { takenBy, takenByEmail }) {
  const meeting = await getMeeting(meetingId)
  const { data, error } = await supabase
    .from('meeting_role_assignments')
    .update({
      status: takenBy ? 'auto' : 'open',
      taken_by_name: takenBy || null,
      taken_by_email: takenBy ? takenByEmail || null : null,
      accepted_at: null,
      is_override: true,
    })
    .eq('meeting_id', meetingId)
    .eq('role_id', roleId)
    .select('role_id')
  if (error) {
    console.error('[mockRolesStore] overrideRole failed:', error.message)
    throw new Error('Could not save this override — check your VPE permissions and try again.')
  }
  if (!data?.length) {
    throw new Error('This role could not be updated. Refresh and check your VPE permissions before trying again.')
  }
  logAction(
    takenBy
      ? `VPE manually assigned ${roleName(roleId, meeting.roles)} to ${takenBy} for ${meeting.dateLabel}`
      : `VPE reopened ${roleName(roleId, meeting.roles)} for ${meeting.dateLabel}`,
  )
  if (takenBy && takenBy !== 'TBD' && meeting.roles[roleId]?.takenByEmail !== takenByEmail) {
    await scoreManualRoleAssignment(meeting, roleId, takenByEmail)
  }
}

// Speaker changes use server-side numbering and a single transaction per pair.
export async function addMeetingRole(meetingId, roleId) {
  const meeting = await getMeeting(meetingId)
  if (!meeting || meeting.finalized || meeting.cancelled) throw new Error('This meeting is unavailable or finalized.')
  const numbered = numberedRole(roleId)
  if (roleId === ADD_SPEAKER_VALUE || numbered?.kind === 'speaker') {
    const { data, error } = await supabase.rpc('add_meeting_speaker_pair', { p_meeting_id: meetingId })
    if (error) throw new Error(error.message || 'Could not add the speaker and evaluator.')
    const position = speakerPairNumbers([...Object.keys(meeting.roles), `speaker-${data}`]).get(data)
    logAction(`VPE added Speaker ${position} and Evaluator ${position} to ${meeting.dateLabel}`)
    return
  }
  if (numbered?.kind === 'evaluator') throw new Error('Use Add a speaker to add a speaker and its evaluator together.')
  const { error } = await supabase.from('meeting_role_assignments').upsert(
    { meeting_id: meetingId, role_id: roleId, status: 'open', club_id: getAccount()?.clubId },
    { onConflict: 'meeting_id,role_id', ignoreDuplicates: true },
  )
  if (error) throw new Error('Could not add this role — check your VPE permissions and try again.')
  logAction(`VPE added ${roleName(roleId, meeting.roles)} to ${meeting.dateLabel}`)
}

export async function removeMeetingRole(meetingId, roleId, reviewedRoles) {
  const meeting = await getMeeting(meetingId)
  if (!meeting || meeting.finalized || meeting.cancelled) throw new Error('This meeting is unavailable or finalized.')
  const numbered = numberedRole(roleId)
  if (numbered?.kind === 'speaker') {
    const { error } = await supabase.rpc('remove_meeting_speaker_pair', {
      p_meeting_id: meetingId, p_speaker_number: numbered.number,
      p_expected_assignments: pairAssignmentSnapshot(reviewedRoles ?? meeting.roles, roleId),
    })
    if (error) throw new Error(error.message || 'Could not remove the speaker and evaluator.')
    const position = speakerPairNumbers(Object.keys(meeting.roles)).get(numbered.number) ?? numbered.number
    logAction(`VPE removed Speaker ${position} and Evaluator ${position} from ${meeting.dateLabel}`)
    return
  }
  if (evaluatorManagedWithSpeaker(roleId, meeting.roles)) throw new Error('Remove the speaker to remove its evaluator together.')
  const { error } = await supabase.from('meeting_role_assignments').delete()
    .eq('meeting_id', meetingId).eq('club_id', getAccount()?.clubId).eq('role_id', roleId)
  if (error) throw new Error('Could not remove this role — check your VPE permissions and try again.')
  logAction(`VPE removed ${roleName(roleId, meeting.roles)} from ${meeting.dateLabel}`)
}

// Picks the best-fit real member (by attendance + role rotation/fairness
// — see mockRosterStore.js) for each still-open role in the meeting,
// instead of the old random-placeholder-name shift. Every successful
// pick is also recorded to role_history, so the algorithm's own output
// becomes next time's input. Uses getMeetingRaw (not the public
// getMeeting/getMeetings) so the automatic cutoff catch-up in
// getMeetings() can call this without looping back into itself.
async function runAutoAssign(meetingId, trigger) {
  const clubId = getAccount()?.clubId
  const meeting = await getMeetingRaw(meetingId)
  const usedNames = new Set(
    Object.values(meeting.roles)
      .map((entry) => entry.takenBy)
      .filter(Boolean),
  )

  const [members, roleHistory, attendanceStats] = await Promise.all([
    getMembers(clubId),
    getRoleHistory(clubId),
    getAttendanceStatsByMember(clubId),
  ])

  let filledCount = 0
  const newAssignments = []
  for (const [roleId, entry] of Object.entries(meeting.roles)) {
    if (entry.status !== 'open' || entry.isOverride || VPE_ONLY_ROLE_IDS.includes(roleId)) continue
    const available = members.filter((m) => !usedNames.has(m.name))
    if (available.length === 0) break
    const [best] = available
      .map((member) => ({
        member,
        score: scoreMemberForRole(member, roleId, roleHistory, attendanceStats),
      }))
      .sort((a, b) => b.score - a.score)
    newAssignments.push({ name: best.member.name, email: best.member.email, roleId })
    usedNames.add(best.member.name)
    filledCount += 1
  }

  let actuallyFilledCount = 0
  for (const assignment of newAssignments) {
    // .select() so a role with no backing row (or one RLS otherwise
    // refuses) is detectable — an update matching zero rows isn't an
    // error in Postgres, so without checking this, a gap like the one
    // found in createMeetingForDate (some roles missing a row entirely)
    // would make auto-assign silently "fill" roles that never actually
    // changed in the database.
    const { data, error } = await supabase
      .from('meeting_role_assignments')
      .update({
        status: 'auto',
        taken_by_name: assignment.name,
        taken_by_email: assignment.email ?? null,
      })
      .eq('meeting_id', meetingId)
      .eq('role_id', assignment.roleId)
      .eq('status', 'open')
      .eq('is_override', false)
      .select()
    if (error) {
      console.error('[mockRolesStore] runAutoAssign failed for', assignment.roleId, error.message)
      continue
    }
    if (!data || data.length === 0) {
      console.error(
        '[mockRolesStore] runAutoAssign matched no row for',
        assignment.roleId,
        '— it may be missing from meeting_role_assignments entirely',
      )
      continue
    }
    actuallyFilledCount += 1
    await recordRoleAssignment(assignment.name, assignment.email, assignment.roleId, clubId)
  }
  filledCount = actuallyFilledCount

  logAction(
    filledCount > 0
      ? `Auto-assign triggered by ${trigger} — ${filledCount} role${filledCount > 1 ? 's' : ''} filled for ${meeting.dateLabel}`
      : `Auto-assign triggered by ${trigger} — no open roles left for ${meeting.dateLabel}`,
  )
  return filledCount
}

export async function autoAssignMeeting(meetingId) {
  return runAutoAssign(meetingId, 'VPE')
}

// Locks the current assignments and records finalization for scoring.
export async function finalizeMeeting(meetingId) {
  const meeting = await getMeeting(meetingId)
  if (!meeting || meeting.finalized || meeting.cancelled) return
  const { data, error } = await supabase
    .from('meetings')
    .update({ finalized: true, finalized_at: new Date().toISOString() })
    .eq('id', meetingId).eq('finalized', false).eq('cancelled', false)
    .select('finalized_at').maybeSingle()
  if (error) throw new Error('Could not finalize roles. Refresh and try again.')
  if (!data) return
  logAction(`VPE finalized roles for ${meeting.dateLabel}`)
  pushNotification({
    type: 'roles_finalized',
    message: `Roles for ${meeting.dateLabel} are finalized — check your assignment.`,
    link: `/roles?meeting=${meetingId}`,
  })
  await scoreVpeFinalize(meeting, data.finalized_at)
  await scoreRoleCompletions(meeting)
  await scorePresidingOfficer(meeting)
}

// Reverses finalizeMeeting — re-opens the meeting for VPE edits (override,
// re-run auto-assign) without touching any assignment rows. No
// pushNotification here (unlike finalize) — unlocking isn't something
// members need pushed at them, it just re-enables VPE editing until the
// VPE re-finalizes.
export async function unfinalizeMeeting(meetingId) {
  const meeting = await getMeeting(meetingId)
  await supabase.from('meetings').update({ finalized: false }).eq('id', meetingId)
  logAction(`VPE unlocked roles for ${meeting.dateLabel} for editing`)
}

// The single meeting that's next up: not cancelled, not yet happened.
// Used to restrict Finalize to only ever this one meeting, and to decide when automated role assignment is due.
export function findNextActiveMeeting(meetings) {
  return meetings.find((m) => !m.cancelled && (m.hoursUntilMeeting ?? -1) >= 0) ?? null
}

// Only the literal next upcoming meeting can be finalized — not "any
// meeting whose predecessor has passed," which could let a VPE jump
// ahead and finalize a meeting weeks out. A meeting that's already
// happened stays finalizable (or re-finalizable, after Unlock to Edit)
// regardless, so fixing a past meeting's roles always still works.
export function canFinalizeMeeting(meetings, meetingId) {
  const meeting = meetings.find((m) => m.id === meetingId)
  if (!meeting || meeting.cancelled) return false
  if ((meeting.hoursUntilMeeting ?? -1) < 0) return true
  return findNextActiveMeeting(meetings)?.id === meetingId
}

// A member's real role history — MemberProfilePage's "Role History".
// Deliberately reads meeting_role_assignments (the live board), not the
// role_history table: role_history's own "meeting_date" is actually the
// date the assignment was *recorded* (see recordRoleAssignment above),
// not the meeting's real date, and it accumulates one row per
// auto-assign pass rather than one per real outcome — so it's the right
// source for scoreMemberForRole's fairness math, but the wrong source
// for a member-facing history list. Past meetings only ("history"), most
// recent first.
//
// Falls back to matching by name when taken_by_email is null — plenty of
// older rows (self-selected before email-tracking was consistent, or
// filled by the pre-resolveFixedRoleAssignee version of PO/SAA auto-fill)
// only ever recorded a name. The name match is a prefix check, not exact
// equality — a member's "name of record" isn't guaranteed stable over
// time (e.g. a roster entry corrected from "Sarvajit" to "Sarvajit
// Srivatsa" mid-way through this club's real history means older rows
// captured the short form). Same known limitation as deriveMyRoleIds
// above: a same-named duplicate could false-match, acceptable for a
// small pilot club, not bulletproof.
export async function getRoleHistoryForEmail(email, name) {
  const normalizedEmail = (email ?? '').trim().toLowerCase()
  const normalizedName = (name ?? '').trim().toLowerCase()
  if (!normalizedEmail && !normalizedName) return []
  const { data, error } = await supabase
    .from('meeting_role_assignments')
    .select('role_id, taken_by_name, taken_by_email, meetings(meeting_date, label)')
    .neq('status', 'open')
    .eq('club_id', getAccount()?.clubId)
  if (error) {
    console.error('[mockRolesStore] getRoleHistoryForEmail failed:', error.message)
    return []
  }
  const today = new Date().toISOString().slice(0, 10)
  return (data ?? [])
    .filter((r) => {
      const emailMatch = r.taken_by_email && r.taken_by_email.toLowerCase() === normalizedEmail
      const recordedName = (r.taken_by_name ?? '').trim().toLowerCase()
      const nameMatch = !r.taken_by_email && recordedName && normalizedName.startsWith(recordedName)
      return (emailMatch || nameMatch) && r.meetings?.meeting_date && r.meetings.meeting_date <= today
    })
    .map((r) => ({
      roleId: r.role_id,
      meetingDate: r.meetings.meeting_date,
      meetingLabel: r.meetings.label,
    }))
    .sort((a, b) => (a.meetingDate < b.meetingDate ? 1 : -1))
}

// Derived fill/phase summary for a meeting — used by the Role Management
// page's status card, each meeting tab's chip, and the finalize-confirm
// gate. Pure — everything it needs is already on the meeting object
// returned by getMeetings(), no extra fetch.
export function getRoleFillSummary(meeting) {
  const entries = Object.values(meeting.roles)
  const filled = entries.filter((r) => !isUnfilledRole(r)).length
  const open = entries.length - filled
  const requiredOpen = Object.entries(meeting.roles).filter(
    ([roleId, r]) => isUnfilledRole(r) && !isOptionalForFinalize(roleId),
  ).length
  const phase = meeting.finalized
    ? requiredOpen > 0
      ? 'finalized-incomplete'
      : 'finalized'
    : requiredOpen === 0
      ? 'ready-to-finalize'
      : meeting.pastCutoff
        ? 'past-cutoff'
        : 'self-select'
  return { total: entries.length, filled, open, requiredOpen, phase }
}

// Cancelling doesn't touch the meeting's agenda/MOM/attendance/roles/
// photos rows at all — every consuming page checks the `cancelled` flag
// and shows a cancelled notice instead of its normal content, so the
// underlying data stays intact and un-cancelling brings it right back.
export async function cancelMeeting(meetingId, reason) {
  const meeting = await getMeeting(meetingId)
  const { error } = await supabase
    .from('meetings')
    .update({ cancelled: true, cancel_reason: reason || null })
    .eq('id', meetingId)
  if (error) {
    console.error('[mockRolesStore] cancelMeeting failed:', error.message)
    throw new Error('Could not cancel this meeting.')
  }
  logAction(`VPE cancelled ${meeting.dateLabel}${reason ? ` — ${reason}` : ''}`)
  pushNotification({
    type: 'meeting_cancelled',
    message: `${meeting.dateLabel} has been cancelled${reason ? `: ${reason}` : '.'}`,
    link: `/roles?meeting=${meetingId}`,
  })
}

export async function uncancelMeeting(meetingId) {
  const meeting = await getMeeting(meetingId)
  const { error } = await supabase
    .from('meetings')
    .update({ cancelled: false, cancel_reason: null })
    .eq('id', meetingId)
  if (error) {
    console.error('[mockRolesStore] uncancelMeeting failed:', error.message)
    throw new Error('Could not un-cancel this meeting.')
  }
  logAction(`VPE un-cancelled ${meeting.dateLabel}`)
}

// Every other meeting-scoped table (agendas, attendance,
// meeting_role_assignments, meeting_photos, moms) is keyed by meeting_id,
// not by date — so changing meeting_date here is all that's needed for
// everything tied to this meeting to follow it to the new day.
export async function rescheduleMeeting(meetingId, newDate) {
  const meeting = await getMeeting(meetingId)
  const { error } = await supabase
    .from('meetings')
    .update({ meeting_date: newDate })
    .eq('id', meetingId)
  if (error) {
    console.error('[mockRolesStore] rescheduleMeeting failed:', error.message)
    throw new Error('Could not reschedule this meeting.')
  }
  logAction(`VPE rescheduled ${meeting.dateLabel} to a new date`)
  pushNotification({
    type: 'meeting_rescheduled',
    message: `A meeting has moved — check the new date for ${meeting.label}.`,
    link: `/roles?meeting=${meetingId}`,
  })
}

// Lets the VPPR backfill a real historical meeting that predates the
// seeded meeting history (e.g. the club's actual first meeting on
// 2026-03-04, well before the earliest seeded row). Chronological
// position among existing meetings decides the label — assigned once
// at creation and never recomputed, so it stays stable even as more
// early meetings get backfilled later, possibly out of order.
export async function createMeetingForDate(date, time) {
  const clubId = getAccount()?.clubId
  const [meetings, configurations] = await Promise.all([getMeetings(), getClubConfigurations(clubId)])
  const previous = [...meetings].filter((m) => m.date && m.date < date && !m.cancelled && /^Meeting \d+$/i.test(m.label)).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id).at(-1)
  const position = previous ? Number(previous.label.match(/\d+$/)[0]) + 1 : 1
  const label = `Meeting ${position}`
  const { data, error } = await supabase
    .from('meetings')
    .insert({ label, meeting_date: date, time: time || configurations.regularMeetingTime, finalized: false, club_id: clubId })
    .select('id')
    .single()
  if (error) {
    console.error('[mockRolesStore] createMeetingForDate failed:', error.message)
    throw new Error('Could not add this meeting.')
  }
  logAction(`Added ${label} for ${formatDateLabel(date)}`)

  // Every configured role gets a real row from the start — not
  // just PO/SAA, and buildRolesObject no longer synthesizes an 'open'
  // entry for a role with no row (that used to paper over a role
  // missing a row entirely, which broke every write path — selectRole,
  // overrideRole, runAutoAssign all use .update(), which silently
  // matches zero rows and does nothing against a role with no backing
  // row at all). The VPE customizes from this starter set per meeting
  // via addMeetingRole/removeMeetingRole (Role Management). PO/SAA get
  // their real current assignee filled in immediately; every other
  // default role is inserted 'open'.
  const fixedAssignees = {}
  for (const roleId of VPE_ONLY_ROLE_IDS) {
    fixedAssignees[roleId] = await resolveFixedRoleAssignee(roleId, clubId)
  }
  const rows = getDefaultMeetingRoleIds(configurations.defaultSpeakerCount).map((roleId) => {
    const assignee = fixedAssignees[roleId]
    return assignee?.name
      ? {
          meeting_id: data.id,
          role_id: roleId,
          status: 'auto',
          taken_by_name: assignee.name,
          taken_by_email: assignee.email ?? null,
          club_id: clubId,
        }
      : { meeting_id: data.id, role_id: roleId, status: 'open', club_id: clubId }
  })
  const { error: rowsError } = await supabase.from('meeting_role_assignments').insert(rows)
  if (rowsError) {
    console.error('[mockRolesStore] createMeetingForDate role rows failed:', rowsError.message)
  }

  return label
}

// Lets the VPPR correct a meeting's auto-assigned number by hand (e.g.
// the chronological-position guess was off once more real history got
// backfilled).
export async function renameMeeting(meetingId, newLabel) {
  const trimmed = newLabel.trim()
  if (!trimmed) return
  const { error } = await supabase.from('meetings').update({ label: trimmed }).eq('id', meetingId)
  if (error) {
    console.error('[mockRolesStore] renameMeeting failed:', error.message)
    throw new Error('Could not update the meeting number.')
  }
  logAction(`Renamed a meeting to ${trimmed}`)
}
