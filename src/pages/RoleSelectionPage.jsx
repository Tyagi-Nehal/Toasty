import ExplainedButton from '../components/ExplainedButton.jsx'
import SkeletonText from '../components/SkeletonText.jsx'
import { DEFAULT_ROLE_IDS, meetingRoleDefinitions } from '../data/roleCatalog.js'
import MeetingRoleBriefing from '../components/MeetingRoleBriefing.jsx'
import SpeechTitleForm from '../components/SpeechTitleForm.jsx'
import { useInvitation } from '../lib/InvitationContext.jsx'
import InvitedMeetingAgenda from '../components/InvitedMeetingAgenda.jsx'
import MeetingSpeechDetails from '../components/MeetingSpeechDetails.jsx'
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle2, X, Lock, CircleDot, ShieldCheck } from 'lucide-react'
import MemberLayout from '../components/MemberLayout.jsx'
import BackOutRoleModal from '../components/BackOutRoleModal.jsx'
import RoleAgendaDetails from '../components/RoleAgendaDetails.jsx'
import CancelledMeetingNotice from '../components/CancelledMeetingNotice.jsx'
import {
  VPE_ONLY_ROLE_IDS,
  declineMyRole,
  getMeetingRoleEntries,
  getInvitedMeetings,
  getMeetings,
  selectRole,
} from '../lib/mockRolesStore.js'
import { getAccount } from '../lib/mockAuth.js'
import { getRosterStatusForEmail } from '../lib/mockRosterStore.js'
import { getClubConfigurations } from '../lib/clubConfigurations.js'
import { getUpcomingBookingMeetings } from '../lib/meetingBooking.js'
import { defaultAgendaMeeting, sortAgendaMeetings } from '../lib/agendaDetails.js'

function StatusBadge({ role, roleId, isMine }) {
  if (isMine) {
    return (
      <span className="flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
        <CheckCircle2 size={13} />
        Your role
      </span>
    )
  }
  if (role.status === 'open' && VPE_ONLY_ROLE_IDS.includes(roleId)) {
    return (
      <span className="flex items-center gap-1 rounded-full bg-ink/10 px-3 py-1 text-xs font-semibold text-ink/50">
        <ShieldCheck size={13} />
        Assigned by VPE
      </span>
    )
  }
  if (role.status === 'open') {
    return (
      <span className="flex items-center gap-1 rounded-full bg-accent/15 px-3 py-1 text-xs font-semibold text-primary">
        <CircleDot size={13} />
        Open
      </span>
    )
  }
  if (role.status === 'auto') {
    return (
      <span className="rounded-full bg-accent/20 px-3 py-1 text-xs font-semibold text-primary">
        {role.isOverride ? 'Auto-assigned by VPE to' : 'Auto-assigned to'} {role.takenBy}
      </span>
    )
  }
  return (
    <span className="rounded-full bg-cream px-3 py-1 text-xs font-medium text-ink/50">
      Taken by {role.takenBy}
    </span>
  )
}

function RoleCard({ role, isMine, loading = false, children }) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-4 ${isMine ? 'border-primary/40' : 'border-accent/25'}`}>
      <div className="min-w-0">
        <p className="font-semibold text-ink">{loading ? <SkeletonText>{role.name}</SkeletonText> : role.name}</p>
        <p className="text-sm text-ink/60">{loading ? <SkeletonText>{role.description}</SkeletonText> : role.description}</p>
      </div>
      <div className="flex items-center gap-3">{children}</div>
    </div>
  )
}

function RolesContent({
  invitedView, bookingMeetingCount, configurationError, meetings, activeMeetingId, bookingMeetings,
  onMeetingChange, loading = false, children,
}) {
  const bookingSummary = `Book a role in each of the next ${bookingMeetingCount ?? 0} upcoming meetings.`

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10"
      role={loading ? 'status' : undefined} aria-label={loading ? 'Loading meeting roles' : undefined}>
      <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">
        {invitedView ? 'Meeting Roles' : 'Select Your Role'}
      </h1>
      {invitedView || loading || bookingMeetingCount != null ? (
        <p className="mt-1 text-sm text-ink/60">
          {invitedView ? 'You are invited to these meetings. The VPE assigns guest roles.'
            : loading ? <SkeletonText>{bookingSummary}</SkeletonText> : bookingSummary}
        </p>
      ) : null}
      {configurationError && <p role="alert" className="mt-3 text-sm text-red-700">{configurationError}</p>}

      <div className="mt-6 max-w-lg">
        <label htmlFor="member-role-meeting-date" className="text-xs font-medium text-ink/50">Meeting date</label>
        <div className="relative mt-1">
          <select id="member-role-meeting-date" value={activeMeetingId ?? ''} disabled={loading}
            onChange={(event) => onMeetingChange(event.target.value)}
            className={`block w-full rounded-lg border border-accent/30 bg-white px-3 py-2 text-sm focus:border-primary focus:outline-none ${loading ? 'text-transparent' : 'text-ink'}`}>
            {loading && <option value="">Loading meeting dates</option>}
            {meetings.map((meeting) => {
              const date = meeting.date
                ? new Date(`${meeting.date}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
                : 'Undated'
              const status = meeting.cancelled ? 'Cancelled' : meeting.finalized ? 'Finalized'
                : bookingMeetings.some((candidate) => candidate.id === meeting.id) ? 'Bookings open' : 'Bookings closed'
              return <option key={meeting.id} value={meeting.id}>{date} — {meeting.label} · {status}</option>
            })}
          </select>
          {loading && <div aria-hidden="true" className="skeleton-shimmer pointer-events-none absolute top-1/2 left-3 h-4 w-48 max-w-[calc(100%_-_3rem)] -translate-y-1/2 rounded" />}
        </div>
      </div>
      {children}
    </div>
  )
}

const defaultRoleRows = meetingRoleDefinitions(DEFAULT_ROLE_IDS)

export function RolesPageSkeleton({ invitedView = false } = {}) {
  return (
    <RolesContent invitedView={invitedView} meetings={[]} bookingMeetings={[]} loading>
      <div aria-hidden="true" className="mt-6 space-y-3">
        {defaultRoleRows.map((role) => (
          <RoleCard key={role.id} role={role} loading>
            <div className="skeleton-shimmer h-6 w-24 rounded-full" />
          </RoleCard>
        ))}
      </div>
    </RolesContent>
  )
}

export default function RoleSelectionPage({ invitedMeetingId = null }) {
  const invitation=useInvitation()
  const invitedClubId=invitation?.clubId
  const invitedView = invitedMeetingId !== null
  const [meetings, setMeetings] = useState([])
  const [backOutTarget, setBackOutTarget] = useState(null)
  const [membership, setMembership] = useState(null)
  const [configurations, setConfigurations] = useState(null)
  const [configurationError, setConfigurationError] = useState('')
  const [loading, setLoading] = useState(true)
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedMeetingId = invitedMeetingId ?? (Number(searchParams.get('meeting')) || null)

  const refresh = useCallback(() => {
    return Promise.all(invitedView ? [getInvitedMeetings(), Promise.resolve({bookingMeetingCount:0})] : [getMeetings(), getClubConfigurations()]).then(([fetched, settings]) => {
      if(invitedClubId)fetched=fetched.filter((meeting)=>meeting.clubId===invitedClubId)
      if (invitedView && !fetched.some((meeting)=>meeting.id===requestedMeetingId)) throw new Error('This invitation is unavailable or has been revoked.')
      setMeetings(fetched)
      setConfigurations(settings)
      setConfigurationError('')
    }).catch((err) => {
      if (invitedView) setMeetings([])
      setConfigurations(null)
      setConfigurationError(err.message || 'Could not load meetings. Please try again.')
    }).finally(() => setLoading(false))
  }, [requestedMeetingId, invitedView, invitedClubId])

  useEffect(() => {
    refresh()
    window.addEventListener('focus', refresh)
    const email = getAccount()?.email
    if (email && !invitedView) getRosterStatusForEmail(email).then(setMembership)
    return () => window.removeEventListener('focus', refresh)
  }, [refresh, invitedView])

  const isActiveMember = !invitedView && membership?.isActive === true

  const activeMeeting = meetings.find((meeting) => meeting.id === requestedMeetingId)
    ?? defaultAgendaMeeting(meetings) ?? meetings.at(-1)
  const activeMeetingId = activeMeeting?.id
  const backOutRoleId = backOutTarget && backOutTarget.meetingId === activeMeetingId ? backOutTarget.roleId : null

  const visibleMeetings = sortAgendaMeetings(meetings)
  const bookingMeetings = getUpcomingBookingMeetings(meetings, configurations?.bookingMeetingCount ?? 0, new Date(), configurations?.timezone)
  const inBookingWindow = bookingMeetings.some((meeting) => meeting.id === activeMeetingId)

  if (!activeMeeting) {
    return (
      <MemberLayout guestMeeting={invitedView ? activeMeetingId || requestedMeetingId || 'unavailable' : null}>
        {loading ? <RolesPageSkeleton invitedView={invitedView} /> : <div className="flex min-h-[50vh] items-center justify-center">
          <div className="text-sm text-ink/50">
            <p role={configurationError ? 'alert' : undefined}>{configurationError || 'No meetings are scheduled yet.'}</p>
            {configurationError && <button type="button" onClick={refresh} className="mt-3 font-semibold text-primary">Try again</button>}
          </div>
        </div>}
      </MemberLayout>
    )
  }

  // A shortage of role players can mean the VPE genuinely gives one
  // person two roles for the same meeting — every one of them shows up
  // here, not just the first.
  const myRoles = getMeetingRoleEntries(activeMeeting.roles).filter((r) =>
    activeMeeting.myRoleIds?.includes(r.id),
  )

  function handleMeetingChange(meetingId) {
    if (invitation) {
      invitation.select(Number(meetingId))
      return
    }
    setSearchParams((params) => {
      const next = new URLSearchParams(params)
      next.set('meeting', meetingId)
      return next
    }, { replace: true })
    setBackOutTarget(null)
  }

  async function handleSelectRole(roleId) {
    try {
      await selectRole(activeMeetingId, roleId)
      refresh()
    } catch (err) {
      window.alert(err.message)
    }
  }

  async function handleBackOutConfirm() {
    try {
      await declineMyRole(activeMeetingId, backOutRoleId)
      refresh()
      setBackOutTarget(null)
    } catch (err) {
      window.alert(err.message)
    }
  }

  return (
    <MemberLayout guestMeeting={invitedView ? activeMeetingId || requestedMeetingId || 'unavailable' : null}>
      <RolesContent
        invitedView={invitedView}
        bookingMeetingCount={configurations?.bookingMeetingCount}
        configurationError={configurationError}
        meetings={visibleMeetings}
        activeMeetingId={activeMeetingId}
        bookingMeetings={bookingMeetings}
        onMeetingChange={handleMeetingChange}
      >
        {invitedView && !activeMeeting.cancelled && <InvitedMeetingAgenda key={activeMeeting.id} meetingId={activeMeeting.id} meeting={activeMeeting} />}

        {activeMeeting.cancelled && (
          <div className="mt-6">
            <CancelledMeetingNotice
              dateLabel={activeMeeting.dateLabel}
              reason={activeMeeting.cancelReason}
            />
          </div>
        )}

        {!invitedView && !activeMeeting.cancelled && membership && !membership.isActive && (
          <div className="mt-6 rounded-2xl bg-cream p-4 text-sm text-ink/60">
            Your membership is inactive — contact the Treasurer to renew. You can
            still view roles. Renew to select or back out of roles.
          </div>
        )}

        {!activeMeeting.cancelled && (
        <>
        {!invitedView && !inBookingWindow && <p className="mt-4 rounded-2xl bg-cream p-4 text-sm text-ink/60">
          New bookings are closed for this meeting. Existing assignments are kept.
        </p>}
        {/* My role card(s) — a shortage of role players can mean the VPE
            genuinely gave this person more than one role for the meeting */}
        {myRoles.map((role) => {
          const entry = activeMeeting.roles[role.id]
          return (
            <div key={`${activeMeetingId}-${role.id}`} className="mt-6 rounded-3xl border border-primary/30 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                    {entry.status === 'auto'
                      ? entry.isOverride
                        ? 'Auto-assigned by VPE'
                        : 'Auto-assigned'
                      : 'Self-selected'}
                  </p>
                  <p className="mt-1 text-lg font-bold text-ink">{role.name}</p>
                  <p className="text-sm text-ink/60">{role.description}</p>
                </div>
                {invitedView || VPE_ONLY_ROLE_IDS.includes(role.id) ? (
                  <p className="flex items-center gap-1.5 text-xs text-ink/40">
                    <ShieldCheck size={13} />
                    Managed by the VPE
                  </p>
                ) : (
                  <ExplainedButton
                    onClick={() => setBackOutTarget({ meetingId: activeMeetingId, roleId: role.id })}
                    reason={activeMeeting.finalized ? 'Roles are finalized. Ask the VPE to unlock this meeting.'
                      : !isActiveMember ? 'Renew your membership with the Treasurer to back out.' : ''}
                    className="flex items-center gap-1.5 rounded-full bg-red-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <X size={15} />
                    Back out
                  </ExplainedButton>
                )}
              </div>
              {role.id.startsWith('speaker-') && <SpeechTitleForm meeting={activeMeeting} roleId={role.id} />}
              <MeetingSpeechDetails key={`${activeMeeting.id}-${role.id}-speech`} meeting={activeMeeting} roleId={role.id} invitedView={invitedView} />
              <RoleAgendaDetails key={`${activeMeeting.id}-${role.id}`} meeting={activeMeeting} roleId={role.id} />
            </div>
          )
        })}

        {!invitedView && getAccount()?.isClubAdmin && (
          <section aria-label="Admin role-player tools" className="mt-6 rounded-3xl border border-primary/30 bg-white p-5">
            <h2 className="text-lg font-bold text-ink">Admin role-player tools</h2>
            <p className="mt-1 text-sm text-ink/60">Test SAA, TMOD, and Grammarian agenda details without changing the assigned role players.</p>
            {['saa', 'tmod', 'grammarian'].filter((roleId) => activeMeeting.roles[roleId] && !activeMeeting.myRoleIds?.includes(roleId)).map((roleId) => (
              <div key={`${activeMeeting.id}-admin-${roleId}`}>
                <h3 className="mt-4 font-semibold text-ink">{roleId === 'saa' ? 'SAA' : roleId === 'tmod' ? 'TMOD' : 'Grammarian'}</h3>
                <RoleAgendaDetails meeting={activeMeeting} roleId={roleId} />
              </div>
            ))}
          </section>
        )}

        <MeetingRoleBriefing key={`briefing-${activeMeeting.id}`} meeting={activeMeeting} />

        {/* Role list — only roles actually on this meeting (Role
            Management can add/remove per meeting, e.g. no Table Topics
            this week, or a one-off custom role), catalog roles first. */}
        <div className="mt-6 space-y-3">
          {getMeetingRoleEntries(activeMeeting.roles).map((role) => {
            const entry = activeMeeting.roles[role.id]
            const isVpeOnly = VPE_ONLY_ROLE_IDS.includes(role.id)
            // Self-select still stays one-role-per-person — this only
            // blocks a member picking a *second* role themselves. A VPE
            // deliberately doubling someone up (role-player shortage)
            // goes through Override/auto-assign, not this gate.
            const canSelect =
              entry.status === 'open' &&
              !isVpeOnly &&
              myRoles.length === 0 &&
              !activeMeeting.finalized &&
              inBookingWindow &&
              isActiveMember
            const isMine = activeMeeting.myRoleIds?.includes(role.id) ?? false

            return (
              <RoleCard key={role.id} role={role} isMine={isMine}>
                  <StatusBadge role={entry} roleId={role.id} isMine={isMine} />
                  {canSelect && (
                    <button
                      type="button"
                      onClick={() => handleSelectRole(role.id)}
                      className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-cream shadow-sm shadow-primary/20 transition hover:bg-primary-dark"
                    >
                      Select this Role
                    </button>
                  )}
                  {!canSelect && entry.status === 'open' && !isMine && !isVpeOnly && (
                    <span
                      className="flex items-center gap-1 text-xs text-ink/40"
                      title={
                        invitedView ? 'The VPE assigns guest roles' : activeMeeting.finalized
                          ? 'Roles for this meeting are finalized'
                          : !inBookingWindow
                            ? 'This meeting is outside the club’s booking window'
                          : !isActiveMember
                            ? 'Your membership is inactive'
                            : 'You already have a role for this meeting'
                      }
                    >
                      <Lock size={12} />
                      {invitedView ? 'VPE assigns guests' : 'Unavailable'}
                    </span>
                  )}
              </RoleCard>
            )
          })}
        </div>
        </>
        )}
      </RolesContent>

      {backOutRoleId && (
        <BackOutRoleModal
          roleName={myRoles.find((r) => r.id === backOutRoleId)?.name ?? ''}
          meetingLabel={`${activeMeeting.dateLabel}, ${activeMeeting.time}`}
          hoursUntilMeeting={activeMeeting.hoursUntilMeeting ?? 999}
          onClose={() => setBackOutTarget(null)}
          onConfirm={handleBackOutConfirm}
        />
      )}
    </MemberLayout>
  )
}
