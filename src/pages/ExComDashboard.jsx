import { defaultAgendaMeeting } from '../lib/agendaDetails.js'
import {
  Activity,
  CalendarDays,
  ClipboardCheck,
  FileEdit,
  FileText,
  GraduationCap,
  ImagePlus,
  Inbox,
  ListChecks,
  MessageSquare,
  Settings,
  UserCheck2,
  UserCog,
  UsersRound,
  Vote,
  Wallet,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import MemberLayout from '../components/MemberLayout.jsx'
import MonthlyWinnersBanner from '../components/MonthlyWinnersBanner.jsx'
import Avatar from '../components/Avatar.jsx'
import { getAccount, hasExcomRole } from '../lib/mockAuth.js'
import {
  getMeetings,
  getNotifications as getRoleNotifications,
} from '../lib/mockRolesStore.js'
import { getPendingSignups } from '../lib/mockMemberSignups.js'
import { getRosterWithStatus } from '../lib/mockRosterStore.js'
import { getAgendaHistory } from '../lib/mockAgendaStore.js'
import { getVisitRequestsLog } from '../lib/mockVisitRequests.js'
import { getAllFeedback } from '../lib/mockFeedbackStore.js'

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

// Merges the app's real, name-driven activity logs (role selection/
// override/auto-assign/finalize, agenda edits/sends, visit requests) into
// one feed, newest first. Renewals/referral logs are excluded — those
// still run off the placeholder roster, a separate documented scope
// boundary, not genuinely real yet.
function getRecentActivity(limit = 6) {
  const combined = [...getRoleNotifications(), ...getAgendaHistory(), ...getVisitRequestsLog()]
  return combined.sort((a, b) => new Date(b.time) - new Date(a.time)).slice(0, limit)
}

const quickActionsByRole = [
  {
    role: 'President',
    actions: [
      { to: '/register-excom', label: 'Register Your EXCOM', icon: UserCog },
      { to: '/excom-deductions', label: 'Deduct ExCom Points', icon: ListChecks },
      { to: '/feedback-inbox', label: 'Feedback Inbox', icon: Inbox },
    ],
  },
  {
    role: 'VPE',
    actions: [
      { to: '/agenda-editor', label: 'Edit Agenda', icon: FileEdit },
      { to: '/role-management', label: 'View Role Status', icon: ListChecks },
      { to: '/club-configurations', label: 'Club Configurations', icon: Settings },
      { to: '/assign-mentors', label: 'Assign Mentors', icon: GraduationCap },
      { to: '/pathway-progress', label: 'Pathway Progress', icon: GraduationCap },
      { to: '/manage-pathways', label: 'Manage Pathways', icon: GraduationCap },
    ],
  },
  {
    role: 'SAA',
    actions: [{ to: '/poll-editor', label: 'Open Poll Editor', icon: Vote }],
  },
  {
    role: 'Secretary',
    actions: [
      { to: '/attendance', label: 'Submit Attendance', icon: ClipboardCheck },
      { to: '/mom', label: 'Submit MOM', icon: FileText },
    ],
  },
  {
    role: 'VPM',
    actions: [
      { to: '/approvals', label: 'View Pending Approvals', icon: UserCheck2 },
    ],
  },
  {
    role: 'Treasurer',
    actions: [
      { to: '/renewals', label: 'View Pending Renewals', icon: Wallet },
    ],
  },
  {
    role: 'VPPR',
    actions: [
      { to: '/photo-upload', label: 'Upload Photos', icon: ImagePlus },
      { to: '/manage-mentors', label: 'Manage Mentors', icon: GraduationCap },
    ],
  },
]

const rosterGrid = 'mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3'
const rosterTile = 'flex items-center gap-2.5 rounded-2xl border border-accent/20 p-3'

function RosterSkeleton() {
  return <div role="status" className={rosterGrid}>
    <span className="sr-only">Loading members</span>
    {[0, 1, 2].map((row) => <div key={row} aria-hidden="true" className={rosterTile}>
      <div className="skeleton-shimmer size-7 shrink-0 rounded-full" />
      <div className="skeleton-shimmer h-4 w-24 min-w-0 rounded" />
      <div className="skeleton-shimmer h-5 w-12 shrink-0 rounded-full" />
    </div>)}
  </div>
}

export default function ExComDashboard({ loadingAccount = false } = {}) {
  const account = getAccount()
  const [pendingSignupsCount, setPendingSignupsCount] = useState(0)
  const [loadingMeeting, setLoadingMeeting] = useState(true)
  const [loadingRoster, setLoadingRoster] = useState(true)
  const [meetingLoadError, setMeetingLoadError] = useState(false)
  const [rosterLoadError, setRosterLoadError] = useState(false)
  const [upcomingMeeting, setUpcomingMeeting] = useState(null)
  const [recentActivity] = useState(() => loadingAccount ? [] : getRecentActivity())
  const [members, setMembers] = useState([])
  const [pendingRenewalsCount, setPendingRenewalsCount] = useState(0)
  const [unreadFeedbackCount, setUnreadFeedbackCount] = useState(0)
  const isVPM = hasExcomRole('VPM')
  const isTreasurer = hasExcomRole('Treasurer')
  const isPresident = hasExcomRole('President')
  const canSeeMembers = isVPM || isTreasurer
  const clubId = account?.clubId
  const [loadingApprovals, setLoadingApprovals] = useState(true)
  const [loadingFeedback, setLoadingFeedback] = useState(true)

  useEffect(() => {
    if (loadingAccount || !clubId) return
    if (isVPM) {
      getPendingSignups(clubId).then((signups) => setPendingSignupsCount(signups.length))
        .catch(() => setPendingSignupsCount('—')).finally(() => setLoadingApprovals(false))
    }
    getMeetings({ includeAgendaTiming: true }).then((meetings) => {
      setUpcomingMeeting(defaultAgendaMeeting(meetings) ?? null)
    }).catch(() => setMeetingLoadError(true)).finally(() => setLoadingMeeting(false))
    if (canSeeMembers) {
      getRosterWithStatus(clubId).then((list) => {
        setMembers(list)
        setPendingRenewalsCount(list.filter((m) => m.paymentStatus !== 'paid').length)
      }).catch(() => setRosterLoadError(true)).finally(() => setLoadingRoster(false))
    }
    if (isPresident) {
      getAllFeedback().then((items) => setUnreadFeedbackCount(items.filter((f) => !f.read).length))
        .catch(() => setUnreadFeedbackCount('—')).finally(() => setLoadingFeedback(false))
    }
  }, [loadingAccount, clubId, canSeeMembers, isPresident, isVPM])

  if (!loadingAccount && !account?.excomRoles?.length) {
    return <Navigate to="/dashboard" replace />
  }

  const firstName = account?.name?.split(' ')[0] ?? 'there'

  const roleEntries = upcomingMeeting ? Object.values(upcomingMeeting.roles) : []
  const filledRoles = roleEntries.filter((r) => r.status !== 'open').length
  const totalRoles = roleEntries.length

  const overviewCards = [
    {
      key: 'meeting',
      loading: loadingMeeting,
      show: true,
      to: '/role-management',
      icon: CalendarDays,
      label: 'Upcoming Meeting',
      value: upcomingMeeting ? `${filledRoles}/${totalRoles} roles filled` : '—',
      sub: upcomingMeeting
        ? `${upcomingMeeting.dateLabel}${upcomingMeeting.time ? `, ${upcomingMeeting.time}` : ''}`
        : meetingLoadError ? 'Reload to try loading meetings again.' : 'No meetings scheduled.',
    },
    {
      key: 'renewals',
      show: isTreasurer,
      loading: loadingRoster,
      to: '/renewals',
      icon: Wallet,
      label: 'Pending Renewals',
      value: rosterLoadError ? '—' : pendingRenewalsCount,
      sub: 'awaiting confirmation',
    },
    {
      key: 'approvals',
      show: isVPM,
      loading: loadingApprovals,
      to: '/approvals',
      icon: UserCheck2,
      label: 'Pending Approvals',
      value: pendingSignupsCount,
      sub: 'new member requests',
    },
    {
      key: 'feedback',
      show: isPresident,
      loading: loadingFeedback,
      to: '/feedback-inbox',
      icon: MessageSquare,
      label: 'Unread Feedback',
      value: unreadFeedbackCount,
      sub: 'in the inbox',
    },
  ].filter((c) => c.show)

  const visibleQuickActions = quickActionsByRole.filter((group) =>
    hasExcomRole(group.role),
  )

  return (
    <MemberLayout>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">
          ExCom Dashboard
        </h1>
        <p className="mt-1 text-sm text-ink/60">
          Welcome back, {firstName}. Here's the club at a glance.
        </p>

        {!loadingAccount && <MonthlyWinnersBanner />}

        {/* Overview cards */}
        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {overviewCards.map(({ key, to, icon: Icon, label, value, sub, loading }) => (
            <Link
              key={key}
              to={to}
              className="rounded-3xl border border-accent/30 bg-white p-5 transition hover:border-primary hover:shadow-sm"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/20 text-primary">
                <Icon size={19} />
              </div>
              <div role={loading ? 'status' : undefined}>
                {loading && <span className="sr-only">Loading {label.toLowerCase()}</span>}
                <p className="mt-3 min-h-8 text-2xl leading-8 font-extrabold text-ink">
                  {loading ? <span aria-hidden="true" className={`skeleton-shimmer inline-block h-6 max-w-full rounded align-middle ${key === 'meeting' ? 'w-36' : 'w-10'}`} /> : value}
                </p>
                <p className="text-sm font-medium text-ink/70">{label}</p>
                <p className="mt-0.5 min-h-4 text-xs leading-4 text-ink/40">
                  {loading ? <span aria-hidden="true" className="skeleton-shimmer inline-block h-3 w-28 max-w-full rounded align-middle" /> : sub}
                </p>
              </div>
            </Link>
          ))}
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          {/* Quick actions */}
          <div className="space-y-6 lg:col-span-2">
            {visibleQuickActions.length > 0 && (
              <div className="rounded-3xl border border-accent/30 bg-white p-6">
                <h2 className="text-sm font-semibold text-ink">Quick Actions</h2>
                {/* A President sees every role's actions at once (hasExcomRole
                    short-circuits true for them) — grouped under each role's
                    own heading here so it's clear who's actually responsible
                    for what, instead of one undifferentiated grid. A plain
                    single-role ExCom member only ever has one group, so the
                    heading is skipped for them — it'd just repeat their own
                    role, already shown elsewhere on this page. */}
                <div className="mt-4 space-y-5">
                  {visibleQuickActions.map((group) => (
                    <div key={group.role}>
                      {visibleQuickActions.length > 1 && (
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-primary/70">
                          {group.role} Tasks
                        </p>
                      )}
                      <div className="grid gap-3 sm:grid-cols-2">
                        {group.actions.map(({ to, label, icon: Icon }) => (
                          <Link
                            key={to}
                            to={to}
                            className="flex items-center gap-3 rounded-2xl border border-accent/30 p-4 transition hover:border-primary hover:shadow-sm"
                          >
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/20 text-primary">
                              <Icon size={17} />
                            </div>
                            <span className="text-sm font-semibold text-ink">
                              {label}
                            </span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Recent activity */}
          <div className="rounded-3xl border border-accent/30 bg-white p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Activity size={16} className="text-primary" />
              Recent Activity
            </div>
            {recentActivity.length > 0 ? (
              <ul className="mt-4 space-y-4">
                {recentActivity.map((item) => (
                  <li key={item.id} className="border-l-2 border-accent/30 pl-3">
                    <p className="text-sm leading-snug text-ink/80">{item.message}</p>
                    <p className="mt-0.5 text-xs text-ink/40">{timeAgo(item.time)}</p>
                  </li>
                ))}
              </ul>
            ) : loadingAccount ? (
              <div role="status" className="mt-4 space-y-4">
                <span className="sr-only">Loading recent activity</span>
                {[0, 1, 2].map((row) => <div key={row} aria-hidden="true" className="space-y-1 border-l-2 border-accent/30 pl-3">
                  <div className="skeleton-shimmer h-4 w-5/6 rounded" />
                  <div className="skeleton-shimmer h-3 w-20 rounded" />
                </div>)}
              </div>
            ) : (
              <p className="mt-4 text-sm text-ink/50">No activity yet.</p>
            )}
          </div>
        </div>

        {/* Members list — visible to VPM/Treasurer (President included via
            the existing superuser rule in hasExcomRole). */}
        {canSeeMembers && (
          <div className="mt-6 rounded-3xl border border-accent/30 bg-white p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <UsersRound size={16} className="text-primary" />
              Members
            </div>
            {members.length > 0 ? (
              <div className={rosterGrid}>
                {members.map((m) => (
                  <div
                    key={m.email}
                    className={rosterTile}
                  >
                    <Avatar name={m.name} size={28} />
                    <span className="min-w-0 truncate text-sm font-medium text-ink">{m.name}</span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                        m.isActive ? 'bg-primary/10 text-primary' : 'bg-ink/10 text-ink/50'
                      }`}
                    >
                      {m.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              loadingRoster ? <RosterSkeleton /> : <p className="mt-4 text-sm text-ink/70">{rosterLoadError ? 'Could not load members. Reload to try again.' : 'No members on the roster yet.'}</p>
            )}
          </div>
        )}
      </div>
    </MemberLayout>
  )
}
