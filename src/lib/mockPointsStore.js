// ExCom points, Phase 1 — every point source computable automatically
// from data the app already has (supabase/schema.sql: excom_points).
// This is an append-only event log, not a running total, so every point
// is auditable and a monthly total is just a filtered sum. Points for a
// role's own routine duty (finalizing, submitting a MOM, uploading
// photos, approving a signup, a renewal) only go to whoever actually
// performed the action themselves, and only if they genuinely hold that
// role right now — primary or "Ass. <role>" (see
// getHeldRoleForEmailAndBase). If the President does someone else's job
// for them (they can reach every ExCom page via the superuser rule in
// hasExcomRole), nobody gets credit for it: not the role's real holder,
// who didn't do the work, and not the President, who doesn't hold that
// role at all. And when a primary role and its associate are both real
// people, each is credited only for what they themselves did — points
// are keyed by (role label, their own email), never folded into "the"
// canonical holder. Shared/incidental categories that don't belong to
// one specific action-taker (growth_bonus) are unaffected by this and
// still fire regardless of who triggered them.
//
// Discretionary awards (SAA/President scores) and the monthly member
// poll are later phases — not handled here.

import { supabase } from './supabaseClient.js'
import { getEmailForRole, getHeldRoleForEmailAndBase } from './mockExcomRegistry.js'
import { getDeclinePenalty, getMeetingDateTime, vpeFinalizationScore } from './points.js'
import { getAccount } from './mockAuth.js'

function normalizeEmail(email) {
  return (email ?? '').trim().toLowerCase()
}

// The currently signed-in account's own email, but only if they
// genuinely hold baseRole right now (primary or its "Ass." variant) —
// null otherwise, including when someone else (typically the
// President) is acting on that role's behalf. Replaces resolving one
// canonical "the" role holder via getEmailForRole: each function below
// now credits whoever's actually doing the work, whether that's the
// primary role or a specific associate.
async function getActingEmailForRole(baseRole, clubId) {
  const acting = normalizeEmail(getAccount()?.email)
  if (!acting) return null
  const held = await getHeldRoleForEmailAndBase(acting, baseRole, clubId)
  return held ? acting : null
}

// Same idea as getActingEmailForRole above, but the President isn't an
// excom_appointments row at all — their role comes from clubs.
// president_email (see verifyPresident in mockClubRegistry.js), so this
// checks that table directly instead.
async function getActingPresidentEmail(clubId) {
  const acting = normalizeEmail(getAccount()?.email)
  if (!acting || !clubId) return null
  const { data } = await supabase
    .from('clubs')
    .select('id')
    .eq('id', clubId)
    .eq('status', 'approved')
    .ilike('president_email', acting)
    .maybeSingle()
  return data ? acting : null
}

function getCurrentMonthRange() {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), 1)
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  return { start: start.toISOString(), end: end.toISOString() }
}

function isWithin48HoursAfter(actionTime, referenceDateTime) {
  if (!referenceDateTime) return false
  const diffMs = new Date(actionTime).getTime() - referenceDateTime.getTime()
  return diffMs >= 0 && diffMs <= 48 * 60 * 60 * 1000
}

async function awardPoints({ role, email, meetingId, category, points, note, subjectEmail, clubId }) {
  const normalized = normalizeEmail(email)
  if (!normalized || !points) return
  const { error } = await supabase.from('excom_points').insert({
    role,
    email: normalized,
    meeting_id: meetingId ?? null,
    category,
    points,
    note: note ?? null,
    subject_email: subjectEmail ? normalizeEmail(subjectEmail) : null,
    club_id: clubId,
  })
  // Scoring is a side effect of a real action (submitting a MOM, etc.) —
  // it should never fail or block that action, only log if it does.
  if (error && error.code !== '23505') console.error('[mockPointsStore] awardPoints failed:', error.message)
}

// Skips if this exact (role, email, category, meeting) has already been
// scored — makes every per-meeting category safe to call again on a
// re-submit/edit without double-awarding.
async function awardPointsOncePerMeeting({ role, email, meetingId, category, points, note, clubId }) {
  const normalized = normalizeEmail(email)
  if (!normalized || !meetingId) return
  const { data: existing } = await supabase
    .from('excom_points')
    .select('id')
    .eq('category', category)
    .eq('meeting_id', meetingId)
    .eq('email', normalized)
    .limit(1)
    .maybeSingle()
  if (existing) return
  await awardPoints({ role, email: normalized, meetingId, category, points, note, clubId })
}

// Same monthly event cap, but also deduped per subject (e.g. the member
// being renewed) — skips entirely if this subject was already scored
// under this category this month, *before* checking the cap, so
// repeated edits to the same subject (a payment-status tweak, a date
// correction) never consume a cap slot that a genuinely different
// subject should get.
async function awardPointsWithMonthlySubjectCap({
  role,
  email,
  subjectEmail,
  category,
  points,
  note,
  maxEventsPerMonth,
  clubId,
}) {
  const normalized = normalizeEmail(email)
  const normalizedSubject = normalizeEmail(subjectEmail)
  if (!normalized || !normalizedSubject) return
  const { start, end } = getCurrentMonthRange()

  const { data: alreadyThisSubject } = await supabase
    .from('excom_points')
    .select('id')
    .eq('role', role)
    .eq('category', category)
    .eq('subject_email', normalizedSubject)
    .eq('club_id', clubId)
    .gte('awarded_at', start)
    .lt('awarded_at', end)
    .limit(1)
    .maybeSingle()
  if (alreadyThisSubject) return

  const { count } = await supabase
    .from('excom_points')
    .select('id', { count: 'exact', head: true })
    .eq('role', role)
    .eq('email', normalized)
    .eq('category', category)
    .eq('club_id', clubId)
    .gte('awarded_at', start)
    .lt('awarded_at', end)
  if ((count ?? 0) >= maxEventsPerMonth) return

  await awardPoints({
    role,
    email: normalized,
    meetingId: null,
    category,
    points,
    note,
    subjectEmail: normalizedSubject,
    clubId,
  })
}

export async function getMonthlyPoints(role, email, clubId) {
  const normalized = normalizeEmail(email)
  if (!normalized) return 0
  const { start, end } = getCurrentMonthRange()
  const { data, error } = await supabase
    .from('excom_points')
    .select('points')
    .eq('role', role)
    .eq('email', normalized)
    .eq('club_id', clubId)
    .gte('awarded_at', start)
    .lt('awarded_at', end)
  if (error) {
    console.error('[mockPointsStore] getMonthlyPoints failed:', error.message)
    return 0
  }
  return (data ?? []).reduce((sum, row) => sum + row.points, 0)
}

export async function getMonthlyBreakdown(role, email, clubId) {
  const normalized = normalizeEmail(email)
  if (!normalized) return []
  const { start, end } = getCurrentMonthRange()
  const { data, error } = await supabase
    .from('excom_points')
    .select('category, points')
    .eq('role', role)
    .eq('email', normalized)
    .eq('club_id', clubId)
    .gte('awarded_at', start)
    .lt('awarded_at', end)
  if (error) {
    console.error('[mockPointsStore] getMonthlyBreakdown failed:', error.message)
    return []
  }
  const byCategory = new Map()
  for (const row of data ?? []) {
    byCategory.set(row.category, (byCategory.get(row.category) ?? 0) + row.points)
  }
  return [...byCategory.entries()].map(([category, points]) => ({ category, points }))
}

export async function scoreVpeFinalize(meeting, finalizedAt) {
  const points = vpeFinalizationScore(meeting, finalizedAt)
  if (!points) return
  const email = await getActingEmailForRole('VPE', meeting.clubId)
  if (!email) return
  await awardPoints({ role: 'VPE', email, meetingId: meeting.id, category: 'roles_finalized_on_time',
    points, note: `Finalized roles at least 12 hours before ${meeting.dateLabel ?? meeting.date}`, clubId: meeting.clubId })
}

export async function scoreManualRoleAssignment(meeting, roleId, takenByEmail) {
  const assignee = normalizeEmail(takenByEmail)
  if (!meeting || meeting.cancelled || !assignee) return
  const email = await getActingEmailForRole('VPE', meeting.clubId)
  if (!email) return
  const [member, guest] = await Promise.all([
    supabase.from('members').select('id').eq('club_id', meeting.clubId)
      .eq('email', assignee).eq('is_test_account', false).limit(1).maybeSingle(),
    supabase.from('meeting_guests').select('id').eq('meeting_id', meeting.id).eq('club_id', meeting.clubId)
      .eq('email', assignee).is('revoked_at', null).in('designation', ['TM', 'DTM']).maybeSingle(),
  ])
  if (!member.data && !guest.data) return
  await awardPoints({ role: 'VPE', email, subjectEmail: roleId, meetingId: meeting.id,
    category: 'manual_role_assignment', points: 2, note: `Manually assigned ${roleId}`, clubId: meeting.clubId })
}

export async function scoreGuestRegistration(meetingId, clubId, guestEmail) {
  const email = await getActingEmailForRole('VPE', clubId)
  if (!email) return
  await awardPoints({ role: 'VPE', email, subjectEmail: guestEmail, meetingId, category: 'guest_registered',
    points: 4, note: 'Registered a meeting guest in View Role Status', clubId })
}

export async function scoreMomSubmission(meeting, submittedAt) {
  if (!meeting) return
  const secretaryEmail = await getActingEmailForRole('Secretary', meeting.clubId)
  if (secretaryEmail && isWithin48HoursAfter(submittedAt, getMeetingDateTime(meeting))) {
    await awardPointsOncePerMeeting({
      role: 'Secretary', email: secretaryEmail, meetingId: meeting.id,
      category: 'mom_on_time', points: 10,
      note: `MOM submitted within 48h for ${meeting.dateLabel ?? meeting.date}`, clubId: meeting.clubId,
    })
  }
}

// Secretary: attendance marked within 48h. Called from submitAttendance().
export async function scoreAttendanceSubmission(meeting, submittedAt) {
  if (!meeting) return
  const secretaryEmail = await getActingEmailForRole('Secretary', meeting.clubId)
  if (!secretaryEmail) return
  const scheduled = getMeetingDateTime(meeting)
  if (!isWithin48HoursAfter(submittedAt, scheduled)) return
  await awardPointsOncePerMeeting({
    role: 'Secretary',
    email: secretaryEmail,
    meetingId: meeting.id,
    category: 'attendance_on_time',
    points: 10,
    note: `Attendance marked within 48h for ${meeting.dateLabel ?? meeting.date}`,
    clubId: meeting.clubId,
  })
}

export async function scorePhotosSubmission(meeting, submittedAt, batchId) {
  if (!meeting || meeting.cancelled || !isWithin48HoursAfter(submittedAt, getMeetingDateTime(meeting))) return
  const email = await getActingEmailForRole('VPPR', meeting.clubId)
  if (!email) return
  await awardPoints({ role: 'VPPR', email, subjectEmail: batchId, meetingId: meeting.id,
    category: 'meeting_photo_upload', points: 15, note: 'Uploaded meeting photos within 48 hours', clubId: meeting.clubId })
}

export async function scoreSignupApproval(clubId, memberEmail) {
  if (!clubId || !memberEmail) return
  const email = await getActingEmailForRole('VPM', clubId)
  if (email) {
    await awardPoints({ role: 'VPM', email, subjectEmail: memberEmail, category: 'new_member_secured',
      points: 35, note: 'Registered a new club member', clubId })
  }
  await checkGrowthBonus(clubId)
}

// Feeds the same shared growth bonus — an ExCom appointment counts as
// club growth too. Called from registerExcomMember().
export async function scoreExcomAppointment(clubId) {
  await checkGrowthBonus(clubId)
}

// VPM + VPPR + Treasurer each get 5, once per calendar month per club,
// the first time any new approval (signup or ExCom appointment) happens
// that month for that club.
async function checkGrowthBonus(clubId) {
  const { start, end } = getCurrentMonthRange()
  const { data: existing } = await supabase
    .from('excom_points')
    .select('id')
    .eq('category', 'growth_bonus')
    .eq('club_id', clubId)
    .gte('awarded_at', start)
    .lt('awarded_at', end)
    .limit(1)
  if (existing && existing.length > 0) return

  const [vpmEmail, vpprEmail, treasurerEmail] = await Promise.all([
    getEmailForRole('VPM', clubId),
    getEmailForRole('VPPR', clubId),
    getEmailForRole('Treasurer', clubId),
  ])
  const recipients = [
    { role: 'VPM', email: vpmEmail },
    { role: 'VPPR', email: vpprEmail },
    { role: 'Treasurer', email: treasurerEmail },
  ].filter((r) => r.email)
  for (const r of recipients) {
    await awardPoints({
      role: r.role,
      email: r.email,
      meetingId: null,
      category: 'growth_bonus',
      points: 5,
      note: 'Club membership grew this month',
      clubId,
    })
  }
}

// Treasurer: renewal of an existing member (capped 4/month) is the
// routine driver — unlike VPM's new-signup problem, renewal work is at
// least somewhat reliable since members rotate through renewal cycles
// continuously, so 20 points x a 4/month cap reaches the same 80
// ceiling every other role has on routine work alone. Renewal of a
// brand-new member (no prior member_renewals row, capped 3/month) is
// bonus credit on top, same pattern as VPE's external_booking — a
// month with real membership growth can push Treasurer past 80.
// Called from updateMemberRenewal() with the member being renewed and
// whether a row already existed *before* the upsert about to happen.
// Deduped per member per month (awardPointsWithMonthlySubjectCap) —
// that same store function fires on every field edit (payment status,
// a single date tweak), not just genuine renewals, so without the
// dedup a Treasurer correcting one member's payment status three times
// in a day would burn three of the month's capped slots on one person.
// Member points (member_points table) — separate from excom_points
// above, which is ExCom-officer scoring only. Categories: role_decline
// (a penalty, tiered by how close to the meeting the decline happens —
// points.js's getDeclinePenalty, called from declineMyRole()),
// guest_attended/guest_converted (referral bonuses, below), and the
// three routine categories further down (meeting_attended,
// role_completed, role_self_selected).
export async function getMemberMonthlyPoints(email) {
  const normalized = normalizeEmail(email)
  if (!normalized) return 0
  const { start, end } = getCurrentMonthRange()
  const { data, error } = await supabase
    .from('member_points')
    .select('points')
    .eq('member_email', normalized)
    .gte('awarded_at', start)
    .lt('awarded_at', end)
  if (error) {
    console.error('[mockPointsStore] getMemberMonthlyPoints failed:', error.message)
    return 0
  }
  return (data ?? []).reduce((sum, row) => sum + row.points, 0)
}

// This-month-only breakdown by category — the member_points counterpart
// to getMonthlyBreakdown (excom_points) above. Lets a page show an
// ExCom member's two point pools side by side, each with its own
// category breakdown, instead of one merged total.
export async function getMemberMonthlyBreakdown(email) {
  const normalized = normalizeEmail(email)
  if (!normalized) return []
  const { start, end } = getCurrentMonthRange()
  const { data, error } = await supabase
    .from('member_points')
    .select('category, points')
    .eq('member_email', normalized)
    .gte('awarded_at', start)
    .lt('awarded_at', end)
  if (error) {
    console.error('[mockPointsStore] getMemberMonthlyBreakdown failed:', error.message)
    return []
  }
  const byCategory = new Map()
  for (const row of data ?? []) {
    byCategory.set(row.category, (byCategory.get(row.category) ?? 0) + row.points)
  }
  return [...byCategory.entries()].map(([category, points]) => ({ category, points }))
}

// All-time total + this-month total + a by-category breakdown, in one
// query — MemberProfilePage's "Points Breakdown" card. Categories can be
// negative (role_decline is a penalty), so this is a plain point total
// per category, not a share-of-total percentage.
export async function getMemberPointsSummary(email) {
  const normalized = normalizeEmail(email)
  if (!normalized) return { total: 0, thisMonth: 0, byCategory: [] }
  const { start, end } = getCurrentMonthRange()
  const { data, error } = await supabase
    .from('member_points')
    .select('points, category, awarded_at')
    .eq('member_email', normalized)
  if (error) {
    console.error('[mockPointsStore] getMemberPointsSummary failed:', error.message)
    return { total: 0, thisMonth: 0, byCategory: [] }
  }
  const rows = data ?? []
  const total = rows.reduce((sum, r) => sum + r.points, 0)
  const thisMonth = rows
    .filter((r) => r.awarded_at >= start && r.awarded_at < end)
    .reduce((sum, r) => sum + r.points, 0)
  const byCategoryMap = {}
  for (const r of rows) byCategoryMap[r.category] = (byCategoryMap[r.category] ?? 0) + r.points
  const byCategory = Object.entries(byCategoryMap).map(([category, points]) => ({ category, points }))
  return { total, thisMonth, byCategory }
}

// Same "already scored this meeting" dedup as awardPointsOncePerMeeting
// above, but against member_points (member_email/member_name, no role
// column) instead of excom_points — safe to call again on a
// re-submitted attendance sheet or a re-finalized meeting without
// double-awarding.
async function awardMemberPointsOncePerMeeting({ email, name, meetingId, category, points, note, clubId }) {
  const normalized = normalizeEmail(email)
  if (!normalized || !meetingId) return
  const { data: existing } = await supabase
    .from('member_points')
    .select('id')
    .eq('category', category)
    .eq('meeting_id', meetingId)
    .eq('member_email', normalized)
    .limit(1)
    .maybeSingle()
  if (existing) return
  const { error } = await supabase.from('member_points').insert({
    member_email: normalized,
    member_name: name ?? null,
    meeting_id: meetingId,
    category,
    points,
    note: note ?? null,
    club_id: clubId,
  })
  if (error) console.error('[mockPointsStore] awardMemberPointsOncePerMeeting failed:', error.message)
}

// Member: attended a meeting — every roster member the Secretary marked
// present when submitting attendance (getAttendanceForMeeting defaults
// everyone to present; the Secretary unchecks absentees). No on-time
// gate here (unlike the Secretary's own attendance_on_time bonus above)
// — a member's attendance credit shouldn't depend on how promptly the
// Secretary happened to submit the sheet. Called from submitAttendance().
export async function scoreMeetingAttendance(meeting, entries) {
  if (!meeting) return
  for (const entry of entries) {
    if (!entry.present) continue
    await awardMemberPointsOncePerMeeting({
      email: entry.email,
      name: entry.name,
      meetingId: meeting.id,
      category: 'meeting_attended',
      points: 5,
      note: `Attended ${meeting.dateLabel ?? meeting.date}`,
      clubId: meeting.clubId,
    })
  }
}

// Member: actually held a filled role (self-selected or auto-assigned,
// PO/SAA included) when the VPE finalized the meeting — every filled
// role counts as "completed" since there's no separate real-world
// "did they actually show up and do it" signal beyond finalization
// itself. Called from finalizeMeeting(), alongside scoreVpeFinalize.
export async function scoreRoleCompletions(meeting) {
  if (!meeting) return
  for (const entry of Object.values(meeting.roles ?? {})) {
    if (entry.status === 'open' || !entry.takenByEmail) continue
    await awardMemberPointsOncePerMeeting({
      email: entry.takenByEmail,
      name: entry.takenBy,
      meetingId: meeting.id,
      category: 'role_completed',
      points: 10,
      note: `Completed a role for ${meeting.dateLabel ?? meeting.date}`,
      clubId: meeting.clubId,
    })
  }
}

// Member: picked a role themselves before the auto-assign cutoff —
// extra credit for initiative, on top of the role_completed points they
// still earn at finalize for actually holding it. Called from
// selectRole(); no dedup needed beyond the row itself — selectRole can
// only ever succeed once per (meeting, role) since it requires the row
// to still be 'open', so this can't double-fire for the same pick.
export async function scoreRoleSelfSelect(meeting, account) {
  const normalized = normalizeEmail(account?.email)
  if (!normalized || !meeting) return
  const { error } = await supabase.from('member_points').insert({
    member_email: normalized,
    member_name: account?.name ?? null,
    meeting_id: meeting.id,
    category: 'role_self_selected',
    points: 5,
    note: `Self-selected a role for ${meeting.dateLabel ?? meeting.date}`,
    club_id: meeting.clubId,
  })
  if (error) console.error('[mockPointsStore] scoreRoleSelfSelect failed:', error.message)
}

export async function scoreRoleDecline(meeting, account) {
  const normalized = normalizeEmail(account?.email)
  if (!normalized || !meeting) return
  const penalty = getDeclinePenalty(meeting.hoursUntilMeeting ?? -1)
  if (!penalty.points) return
  const { error } = await supabase.from('member_points').insert({
    member_email: normalized,
    member_name: account?.name ?? null,
    meeting_id: meeting.id ?? null,
    category: 'role_decline',
    points: penalty.points,
    note: `Declined a role for ${meeting.dateLabel ?? meeting.date} (${penalty.label.toLowerCase()})`,
    club_id: meeting.clubId,
  })
  // Scoring is a side effect of the real decline — it should never fail
  // or block that action, only log if it does.
  if (error) console.error('[mockPointsStore] scoreRoleDecline failed:', error.message)
}

// Best-effort name -> email lookup for a real roster member, via their
// own approved signup (the only place in this schema that pairs a real
// member's name with a real email — the seeded `members` roster table
// has no email column at all). Returns null if the member never signed
// up through the app themselves (e.g. a pre-existing member from the
// original attendance-sheet seed) — same identity gap as
// deriveMyRoleIds's name-fallback in mockRolesStore.js.
async function resolveMemberEmailByName(name, clubId) {
  const { data } = await supabase
    .from('member_signups')
    .select('email')
    .eq('status', 'approved')
    .eq('club_id', clubId)
    .ilike('name', name)
    .limit(1)
    .maybeSingle()
  return data?.email ?? null
}

// Referral points, from the VPM's New Member Approvals page —
// mockApprovalsStore.js's recordGuestAttended/recordGuestConverted.
// member_email may end up null (see resolveMemberEmailByName above);
// the row is still recorded by name for audit purposes, it just won't
// surface in that member's own "points this month" total until their
// real email is known.
// Returns { matched } so the caller (mockApprovalsStore.js) can tell the
// VPM right away when a referral's points couldn't be attached to a real
// member email, instead of that only being discoverable later via
// getUnmatchedReferralPoints below.
export async function awardReferralPoints(memberName, category, points, clubId) {
  const trimmedName = (memberName ?? '').trim()
  if (!trimmedName) return { matched: false }
  const email = await resolveMemberEmailByName(trimmedName, clubId)
  const { error } = await supabase.from('member_points').insert({
    member_email: email,
    member_name: trimmedName,
    meeting_id: null,
    category,
    points,
    note:
      category === 'guest_attended'
        ? `${trimmedName}'s guest attended a meeting`
        : `${trimmedName}'s guest converted to a member`,
    club_id: clubId,
  })
  if (error) console.error('[mockPointsStore] awardReferralPoints failed:', error.message)
  return { matched: Boolean(email) }
}

// VPM's own +10 bonus when a referred guest converts — a real ExCom
// role with a real email, no identity gap here, so this goes into
// excom_points like every other VPM category.
export async function awardVpmReferralBonus(clubId) {
  const vpmEmail = await getActingEmailForRole('VPM', clubId)
  if (!vpmEmail) return
  await awardPoints({
    role: 'VPM',
    email: vpmEmail,
    meetingId: null,
    category: 'guest_converted_bonus',
    points: 10,
    note: 'A member-referred guest converted to a member',
    clubId,
  })
}

export async function scoreRenewal(memberEmail, hadExistingRow, clubId) {
  const treasurerEmail = await getActingEmailForRole('Treasurer', clubId)
  if (!treasurerEmail) return
  if (hadExistingRow) {
    await awardPointsWithMonthlySubjectCap({
      role: 'Treasurer',
      email: treasurerEmail,
      subjectEmail: memberEmail,
      category: 'renewal_existing_member',
      points: 20,
      note: 'Renewal of an existing member',
      maxEventsPerMonth: 4,
      clubId,
    })
  } else {
    await awardPointsWithMonthlySubjectCap({
      role: 'Treasurer',
      email: treasurerEmail,
      subjectEmail: memberEmail,
      category: 'renewal_new_member',
      points: 15,
      note: 'Renewal of a new member',
      maxEventsPerMonth: 3,
      clubId,
    })
  }
}

// President: responded to a Feedback Inbox item within 48h of it being
// submitted — the first real, automatic President point source (was
// always 0 before; the Feedback Inbox/poll/discretionary sources were
// planned but never built). Deduped per feedback item forever (via
// awardPointsWithMonthlySubjectCap's subject-cap check, keyed by a
// synthetic "feedback-<id>" subject — feedback items have no email of
// their own to key off), capped at 4/month so this reaches the same
// ~80-point ceiling every other role has on routine work. Called from
// toggleResolved() in mockFeedbackStore.js, only on the transition into
// resolved (never on un-resolve, and never again if re-resolved after
// being un-resolved past the 48h window).
export async function scoreFeedbackResponse(feedbackId, submittedAt, resolvedAt, clubId) {
  const presidentEmail = await getActingPresidentEmail(clubId)
  if (!presidentEmail || !submittedAt || !resolvedAt) return
  const diffMs = new Date(resolvedAt).getTime() - new Date(submittedAt).getTime()
  if (diffMs < 0 || diffMs > 48 * 60 * 60 * 1000) return
  await awardPointsWithMonthlySubjectCap({
    role: 'President',
    email: presidentEmail,
    subjectEmail: `feedback-${feedbackId}`,
    category: 'feedback_resolved',
    points: 20,
    note: 'Resolved a Feedback Inbox item within 48h',
    maxEventsPerMonth: 4,
    clubId,
  })
}

// PO defaults to the President and can be reassigned in View Role Status.
export async function scorePresidingOfficer(meeting) {
  const assignment = meeting?.roles?.po
  const email = normalizeEmail(assignment?.takenByEmail)
  if (!email || meeting.cancelled || !['taken', 'auto'].includes(assignment.status)) return

  const { data: club, error } = await supabase.from('clubs')
    .select('president_email')
    .eq('id', meeting.clubId)
    .eq('status', 'approved')
    .maybeSingle()
  if (error || !club) return

  const isPresident = email === normalizeEmail(club.president_email)
  if (!isPresident && !await getHeldRoleForEmailAndBase(email, 'VPE', meeting.clubId)) return

  await awardPointsOncePerMeeting({
    role: isPresident ? 'President' : 'VPE',
    email,
    meetingId: meeting.id,
    category: isPresident ? 'meeting_presided' : 'vpe_meeting_presided',
    points: isPresident ? 20 : 10,
    note: `Presided over ${meeting.dateLabel ?? meeting.date}`,
    clubId: meeting.clubId,
  })
}

// VPM/Treasurer: a baseline attendance floor so a role whose real duties
// (a signup applying, a renewal coming due) don't happen every month isn't
// stuck at 0 through no fault of the officer — smaller than the other
// roles' routine categories since it's a floor, not a substitute for
// actually doing the job. Called from scoreMeetingAttendance() (member
// points) for every present entry, alongside the member-pool credit —
// only fires for whoever genuinely holds VPM/Treasurer (or their "Ass."
// variant) right now, via getHeldRoleForEmailAndBase.
export async function scoreExcomAttendanceFloor(meeting, entries) {
  if (!meeting) return
  for (const entry of entries) {
    if (!entry.present || !entry.email) continue
    const held = await getHeldRoleForEmailAndBase(normalizeEmail(entry.email), 'VPM', meeting.clubId)
      || await getHeldRoleForEmailAndBase(normalizeEmail(entry.email), 'Treasurer', meeting.clubId)
    if (!held) continue
    await awardPointsOncePerMeeting({
      role: held,
      email: entry.email,
      meetingId: meeting.id,
      category: 'excom_attendance',
      points: 10,
      note: `Attended ${meeting.dateLabel ?? meeting.date}`,
      clubId: meeting.clubId,
    })
  }
}

// Which month's winners the dashboards should announce right now: the
// month's last day (showing that month) through the 3rd of the next month
// (still showing the month that just ended), so someone who doesn't open
// the app on the exact last day still sees the result. null otherwise.
export function getWinnerAnnouncementMonth(now = new Date()) {
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  if (now.getDate() === lastDay) return { year: now.getFullYear(), month: now.getMonth() }
  if (now.getDate() <= 3) {
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    return { year: prev.getFullYear(), month: prev.getMonth() }
  }
  return null
}

function topScorers(totals) {
  const entries = [...totals.values()].filter((e) => e.points > 0)
  if (entries.length === 0) return []
  const best = Math.max(...entries.map((e) => e.points))
  return entries.filter((e) => e.points === best)
}

// Best Toastmaster (member_points) and Best ExCom (excom_points) for one
// calendar month — the two pools are ranked separately, never summed.
// Ties return every tied person rather than picking one arbitrarily.
export async function getMonthlyWinners({ year, month }, clubId) {
  const start = new Date(year, month, 1).toISOString()
  const end = new Date(year, month + 1, 1).toISOString()

  const [memberRes, excomRes, apptRes, clubRes] = await Promise.all([
    supabase
      .from('member_points')
      .select('member_email, member_name, points')
      .eq('club_id', clubId)
      .not('member_email', 'is', null)
      .gte('awarded_at', start)
      .lt('awarded_at', end),
    supabase
      .from('excom_points')
      .select('email, role, points')
      .eq('club_id', clubId)
      .gte('awarded_at', start)
      .lt('awarded_at', end),
    supabase.from('excom_appointments').select('email, name').eq('club_id', clubId),
    supabase.from('clubs').select('president_email, president_name').eq('id', clubId).maybeSingle(),
  ])
  if (memberRes.error || excomRes.error) {
    console.error(
      '[mockPointsStore] getMonthlyWinners failed:',
      (memberRes.error ?? excomRes.error).message,
    )
    return { toastmasters: [], excom: [] }
  }

  const memberTotals = new Map()
  for (const r of memberRes.data ?? []) {
    const key = normalizeEmail(r.member_email)
    const cur = memberTotals.get(key) ?? { email: key, name: r.member_name || key, points: 0 }
    cur.points += r.points
    if (r.member_name) cur.name = r.member_name
    memberTotals.set(key, cur)
  }

  const names = new Map()
  for (const a of apptRes.data ?? []) names.set(normalizeEmail(a.email), a.name)
  if (clubRes.data?.president_email) {
    names.set(normalizeEmail(clubRes.data.president_email), clubRes.data.president_name)
  }
  const excomTotals = new Map()
  for (const r of excomRes.data ?? []) {
    const key = normalizeEmail(r.email)
    const cur = excomTotals.get(key) ?? { email: key, name: names.get(key) || key, role: r.role, points: 0 }
    cur.points += r.points
    excomTotals.set(key, cur)
  }

  return { toastmasters: topScorers(memberTotals), excom: topScorers(excomTotals) }
}

// Referral points (guest_attended/guest_converted) can end up with no
// real member_email attached — resolveMemberEmailByName only matches a
// member who signed up through the app themselves; an older/seed member
// (added straight to the roster, never signed up) has no email on file
// to match. Those rows are still recorded (by name, for audit purposes)
// but never show up in that member's own "points this month" total,
// which is easy to miss. Surfaces them to the VPM (New Member Approvals
// page) so a name mismatch can be caught and fixed.
export async function getUnmatchedReferralPoints(clubId) {
  const { data, error } = await supabase
    .from('member_points')
    .select('id, member_name, category, points, awarded_at')
    .is('member_email', null)
    .in('category', ['guest_attended', 'guest_converted'])
    .eq('club_id', clubId)
    .order('awarded_at', { ascending: false })
  if (error) {
    console.error('[mockPointsStore] getUnmatchedReferralPoints failed:', error.message)
    return []
  }
  return data ?? []
}

// Every individual point event for one person, newest first — the audit
// trail behind the monthly totals, so a member can see exactly when, how
// and why each point (or penalty) was recorded. meetingDate/meetingLabel
// come from the linked meeting when there is one (referral, feedback and
// renewal points aren't tied to a meeting).
function toLedgerRow(row) {
  return {
    id: row.id,
    category: row.category,
    points: row.points,
    note: row.note ?? '',
    awardedAt: row.awarded_at,
    role: row.role ?? null,
    meetingDate: row.meetings?.meeting_date ?? null,
    meetingLabel: row.meetings?.label ?? null,
  }
}

export async function getMemberPointsLedger(email) {
  const normalized = normalizeEmail(email)
  if (!normalized) return []
  const { data, error } = await supabase
    .from('member_points')
    .select('id, category, points, note, awarded_at, meetings(meeting_date, label)')
    .eq('member_email', normalized)
    .order('awarded_at', { ascending: false })
  if (error) {
    console.error('[mockPointsStore] getMemberPointsLedger failed:', error.message)
    return []
  }
  return (data ?? []).map(toLedgerRow)
}

export async function getExcomPointsLedger(email, clubId) {
  const normalized = normalizeEmail(email)
  if (!normalized) return []
  const { data, error } = await supabase
    .from('excom_points')
    .select('id, role, category, points, note, awarded_at, meetings(meeting_date, label)')
    .eq('email', normalized)
    .eq('club_id', clubId)
    .order('awarded_at', { ascending: false })
  if (error) {
    console.error('[mockPointsStore] getExcomPointsLedger failed:', error.message)
    return []
  }
  return (data ?? []).map(toLedgerRow)
}
