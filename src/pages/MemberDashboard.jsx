import LoadingSkeleton from '../components/LoadingSkeleton.jsx'
import { useInvitation } from '../lib/InvitationContext.jsx'
import MeetingDateSelect from '../components/MeetingDateSelect.jsx'
import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  TrendingUp,
  CalendarDays,
  Bell,
} from 'lucide-react'
import MemberLayout from '../components/MemberLayout.jsx'
import UpcomingMeetingCard from '../components/UpcomingMeetingCard.jsx'
import { getClubConfigurations } from '../lib/clubConfigurations.js'
import { getUpcomingBookingMeetings } from '../lib/meetingBooking.js'
import BackOutRoleModal from '../components/BackOutRoleModal.jsx'
import MonthlyWinnersBanner from '../components/MonthlyWinnersBanner.jsx'
import { getAccount } from '../lib/mockAuth.js'
import {
  declineMyRole,
  getMeetingRoleEntries,
  getMeetings,
} from '../lib/mockRolesStore.js'
import { getRosterStatusForEmail } from '../lib/mockRosterStore.js'
import { getMemberMonthlyPoints } from '../lib/mockPointsStore.js'
import { useMemberNotifications } from '../lib/useMemberNotifications.js'
import { notificationIcons, defaultNotificationIcon } from '../components/notificationMeta.js'

function formatDate(dateStr) {
  if (!dateStr) return ''
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function timeAgo(isoString) {
  const diffMs = Date.now() - new Date(isoString).getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min${mins > 1 ? 's' : ''} ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`
  const days = Math.floor(hours / 24)
  return `${days} day${days > 1 ? 's' : ''} ago`
}

export default function MemberDashboard() {
  const invitation=useInvitation()
  const invitedMeetings=invitation?.meetings
  const account = getAccount()
  const firstName = account?.name?.split(' ')[0] ?? 'there'
  const location = useLocation()
  const email = account?.email
  const clubId = account?.clubId

  const [meetings, setMeetings] = useState([])
  const [loadingMeeting, setLoadingMeeting] = useState(true)
  const [backOutTarget, setBackOutTarget] = useState(null)
  const notificationsFeed = useMemberNotifications({
    clubId,
    enabled: Boolean(invitation) || account?.status === 'approved',
    invitedMeetingIds: invitation?.meetings.map((meeting) => meeting.id) ?? null,
  })
  const notifications = invitation
    ? [...notificationsFeed.notifications, ...invitation.meetings.map((meeting) => ({ id: meeting.id, type: 'role_assigned', message: `You are invited to ${meeting.label} · ${meeting.dateLabel}.`, link: invitation.path(meeting.id, 'dashboard'), time: new Date().toISOString(), read: true }))]
    : notificationsFeed.notifications
  const [membership, setMembership] = useState(null)
  const [points, setPoints] = useState(0)
  const [configurations, setConfigurations] = useState(null)
  const [meetingError, setMeetingError] = useState('')

  const refresh = useCallback(() => {
    return Promise.all(invitedMeetings ? [Promise.resolve(invitedMeetings), Promise.resolve(null)] : [getMeetings(), getClubConfigurations(clubId)]).then(([fetched, settings]) => {
      setMeetings(fetched)
      setConfigurations(settings)
      setMeetingError('')
    }).catch((err) => {
      setConfigurations(null)
      setMeetingError(err.message || 'Could not load upcoming meetings.')
    }).finally(() => setLoadingMeeting(false))
  }, [clubId, invitedMeetings])

  useEffect(() => {
    refresh()
    window.addEventListener('focus', refresh)
    if (email && !invitedMeetings) {
      getRosterStatusForEmail(email).then(setMembership)
      getMemberMonthlyPoints(email).then(setPoints)
    }
    return () => window.removeEventListener('focus', refresh)
  }, [refresh, email, invitedMeetings])

  useEffect(() => {
    if (location.hash === '#notifications') {
      document.getElementById('notifications')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [location.hash])

  const upcomingMeetings = invitation ? meetings.filter((meeting)=>meeting.id===invitation.meetingId) : getUpcomingBookingMeetings(meetings, configurations?.bookingMeetingCount ?? 0, new Date(), configurations?.timezone)

  async function handleBackOutConfirm() {
    try {
      await declineMyRole(backOutTarget.meeting.id, backOutTarget.roleId)
      refresh()
      setBackOutTarget(null)
    } catch (err) {
      window.alert(err.message)
    }
  }

  return (
    <MemberLayout notificationsFeed={notificationsFeed}>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">
            Hi {firstName}!
          </h1>
          {membership && (
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                membership.isActive ? 'bg-primary/10 text-primary' : 'bg-ink/10 text-ink/50'
              }`}
            >
              {membership.isActive ? 'Active' : 'Inactive'}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-ink/60">
          Plan ahead for your club’s upcoming meetings.
        </p>
        {membership && (
          <p className="mt-1 text-xs text-ink/50">
            {membership.isActive
              ? `Membership active until ${formatDate(membership.membershipEnd)}`
              : membership.membershipEnd
                ? `Membership expired ${formatDate(membership.membershipEnd)} — contact the Treasurer to renew.`
                : 'No membership on file yet — contact the Treasurer.'}
          </p>
        )}

        {invitation && <MeetingDateSelect meetings={invitation.meetings} value={invitation.meetingId} onChange={invitation.select} />}
        {!invitation && <MonthlyWinnersBanner />}

        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          {/* Main column */}
          <div className="space-y-6 lg:col-span-2">
            {/* Points card */}
            {!invitation && <div className="rounded-3xl border border-accent/30 bg-white p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-ink/60">My points this month</p>
                  <p className="text-3xl font-extrabold text-ink">
                    {points}
                    <span className="ml-1 text-base font-medium text-ink/40">pts</span>
                  </p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/20 text-primary">
                  <TrendingUp size={22} />
                </div>
              </div>
              <p className="mt-3 text-xs text-ink/50">
                {points < 0
                  ? 'Includes a deduction for backing out of a role this month.'
                  : 'No point activity yet this month.'}
              </p>
            </div>}

            <section className="rounded-3xl border border-accent/30 bg-white p-6">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-primary"><CalendarDays size={16} />{invitation ? 'Meeting' : 'Upcoming Meetings'}</h2>
              {configurations && <p className="mt-2 text-xs text-ink/50">Booking window: next {configurations.bookingMeetingCount} scheduled meetings.</p>}
              {loadingMeeting ? <LoadingSkeleton compact spacing="mt-0" layout="upcoming-meetings" label="Loading upcoming meetings" />
                : meetingError ? <div className="mt-3 text-sm text-red-700"><p role="alert">{meetingError}</p><button type="button" onClick={refresh} className="mt-2 font-semibold text-primary">Try again</button></div>
                  : upcomingMeetings.length === 0 ? <p className="mt-3 text-sm text-ink/50">No upcoming meetings scheduled yet.</p>
                    : <div className="mt-4 space-y-4">{upcomingMeetings.map((meeting) => (
                      <UpcomingMeetingCard key={meeting.id} meeting={meeting} membership={membership}
                        onBackOut={(selected, roleId) => setBackOutTarget({ meeting: selected, roleId })} />
                    ))}</div>}
            </section>
          </div>

          {/* Notifications panel */}
          <div
            id="notifications"
            className="scroll-mt-24 rounded-3xl border border-accent/30 bg-white p-6"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Bell size={16} className="text-primary" />
                Notifications
              </div>
              {notifications.some((n) => !n.read) && (
                <button
                  type="button"
                  onClick={notificationsFeed.markNotificationsRead}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Mark all as read
                </button>
              )}
            </div>
            {notificationsFeed.readError && <p role="alert" className="mt-2 text-xs text-red-700">{notificationsFeed.readError}</p>}
            <ul className="mt-4 space-y-3">
              {notifications.map((n) => {
                const Icon = notificationIcons[n.type] ?? defaultNotificationIcon
                const Wrapper = n.link ? Link : 'div'
                return (
                  <li key={n.id}>
                    <Wrapper
                      {...(n.link ? { to: n.link } : {})}
                      className={`flex gap-3 ${n.link ? 'rounded-xl transition hover:bg-cream' : ''}`}
                    >
                      <div
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                          n.read ? 'bg-cream text-ink/40' : 'bg-accent/20 text-primary'
                        }`}
                      >
                        <Icon size={14} />
                      </div>
                      <div className="min-w-0">
                        <p
                          className={`whitespace-pre-line break-words text-sm leading-snug ${
                            n.read ? 'text-ink/60' : 'font-medium text-ink'
                          }`}
                        >
                          {n.message}
                        </p>
                        <p className="mt-0.5 text-xs text-ink/40">{timeAgo(n.time)}</p>
                      </div>
                    </Wrapper>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      </div>

      {backOutTarget && (
        <BackOutRoleModal
          roleName={getMeetingRoleEntries(backOutTarget.meeting.roles).find((role) => role.id === backOutTarget.roleId)?.name ?? ''}
          meetingLabel={`${backOutTarget.meeting.dateLabel}, ${backOutTarget.meeting.time}`}
          hoursUntilMeeting={backOutTarget.meeting.hoursUntilMeeting ?? 999}
          onClose={() => setBackOutTarget(null)}
          onConfirm={handleBackOutConfirm}
        />
      )}
    </MemberLayout>
  )
}
