import { useAuth } from '../lib/AuthContext.jsx'
import { useInvitation } from '../lib/InvitationContext.jsx'
import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import {
  Bell,
  Check,
  Building2,
  ChevronDown,
  LogOut,
  LayoutDashboard,
  ClipboardList,
  CalendarDays,
  Images,
  ClipboardCheck,
  BookOpen,
  LayoutGrid,
  Trophy,
} from 'lucide-react'
import Logo from './Logo.jsx'
import Avatar from './Avatar.jsx'
import { getAccount, hasExcomRole, getDisplayRole, switchActiveClub } from '../lib/mockAuth.js'
import { useMemberNotifications } from '../lib/useMemberNotifications.js'
import { memberNavSection } from '../lib/pageNavigation.js'
import { notificationIcons, defaultNotificationIcon } from './notificationMeta.js'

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

const baseNavLinks = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/roles', label: 'Roles', icon: ClipboardList },
  { to: '/agenda', label: 'Agenda', icon: CalendarDays },
  { to: '/minutes', label: 'Minutes', icon: BookOpen },
  { to: '/attendance-log', label: 'Attendance', icon: ClipboardCheck },
  { to: '/photos', label: 'Photos', icon: Images },
  { to: '/achievements', label: 'Achievements', icon: Trophy },
  { to: '/pathways', label: 'Pathways', icon: BookOpen },
  // Voting Poll nav link removed on request — the /poll route and the
  // SAA's poll editor (reachable via the ExCom tab) are untouched, so
  // this can come back by just re-adding the link if needed later.
]

// Secretary's Attendance/MOM submit forms, SAA's Poll Editor, VPM's
// Approvals, and President's Feedback Inbox are all reachable via the
// ExCom tab's quick actions (see ExComDashboard.jsx) — not duplicated
// here as their own top-level tabs.
const excomNavLinks = []

// Only rendered when account.presidentClubs has more than one entry
// (mockAuth.js only populates it in that case) — a president of a
// single club, everyone today, sees nothing here at all. Switching
// writes the choice server-side (current_club_id() reads it on every
// RLS query from then on), then reloads the page so every already-
// loaded store/page re-fetches under the new club instead of showing a
// stale mix of the old and new club's data.
function ClubSwitcher({ account }) {
  const [open, setOpen] = useState(false)
  const [switching, setSwitching] = useState(false)

  async function handleSwitch(clubId) {
    if (clubId === account.clubId || switching) {
      setOpen(false)
      return
    }
    setSwitching(true)
    await switchActiveClub(clubId)
    window.location.reload()
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={switching}
        className="flex items-center gap-1.5 rounded-full border border-accent/30 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition hover:border-primary/50 disabled:opacity-50"
      >
        <Building2 size={13} className="text-primary" />
        <span className="max-w-[9rem] truncate">{account.clubName ?? 'Switch club'}</span>
        <ChevronDown size={13} />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute left-0 z-20 mt-2 w-56 rounded-xl border border-accent/30 bg-white p-1.5 shadow-lg">
            <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink/40">
              Acting as president of
            </p>
            {account.presidentClubs.map((club) => (
              <button
                key={club.id}
                type="button"
                onClick={() => handleSwitch(club.id)}
                className={`block w-full truncate rounded-lg px-2.5 py-2 text-left text-sm transition ${
                  club.id === account.clubId
                    ? 'bg-primary/10 font-semibold text-primary'
                    : 'text-ink hover:bg-cream'
                }`}
              >
                {club.name}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

let previousMemberTab = null

export default function MemberLayout({ children, guestMeeting = null, notificationsFeed }) {
  const {signOut}=useAuth()
  const invitation=useInvitation()
  guestMeeting=invitation?.meetingId ?? guestMeeting
  const [menuOpen, setMenuOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const account = getAccount()
  const ownFeed = useMemberNotifications({
    clubId: account?.clubId,
    enabled: !notificationsFeed && (Boolean(invitation) || (!guestMeeting && account?.status === 'approved')),
    invitedMeetingIds: invitation?.meetings.map((meeting) => meeting.id) ?? null,
  })
  const { notifications, markNotificationsRead, refreshLocal, readError } = notificationsFeed ?? ownFeed
  const unreadCount = notifications.filter((n) => !n.read).length
  // Straight back to this member's own club page, not a hardcoded
  // "whichever club happens to be first" — was getApprovedClubs()[0]
  // before club_id existed on the account, which meant a second club's
  // members would land on the first club's page instead of their own.
  // Falls back to '/' (the generic "find your club" landing page) while
  // still loading or for an account with no club on file yet.
  const clubHomeLink = guestMeeting ? '/invitations' : account?.clubId ? `/club/${account.clubId}` : '/'
  const isExcomMember = (account?.excomRoles?.length ?? 0) > 0
  const navLinks = invitation ? baseNavLinks.map((link)=>({...link,to:invitation.path(invitation.meetingId,link.to === '/attendance-log' ? 'attendance' : link.to === '/dashboard' ? 'dashboard' : link.to.slice(1))})) : guestMeeting ? [{ to:'/invitations',label:'Invitations',icon:CalendarDays },...(guestMeeting === 'profile' ? [] : [{to:`/invited-meetings/${guestMeeting}/roles`,label:'Roles',icon:ClipboardList}])] : [
    ...baseNavLinks,
    ...(isExcomMember
      ? [{ to: '/excom-dashboard', label: 'ExCom', icon: LayoutGrid }]
      : []),
    ...excomNavLinks.filter((link) => hasExcomRole(link.role)),
  ]

  const currentTab = invitation
    ? invitation.path(invitation.meetingId, invitation.view)
    : guestMeeting === 'profile' ? '/invitations'
      : guestMeeting ? location.pathname : memberNavSection(location.pathname, location.state?.memberTab)
  const activeTab = navLinks.find(({ to }) => to === currentTab)?.to ?? navLinks[0]?.to

  const navigationRef = useRef(null)
  const pillRef = useRef(null)
  useLayoutEffect(() => {
    const nav = navigationRef.current
    const pill = pillRef.current
    const selected = nav.querySelector('[aria-current]')
    if (!selected) return
    const previous = Array.from(nav.querySelectorAll('a')).find((link) => link.getAttribute('href') === previousMemberTab)
    previousMemberTab = activeTab

    function placePill() {
      pill.style.transform = `translate(${selected.offsetLeft}px, ${selected.offsetTop}px)`
      pill.style.width = `${selected.offsetWidth}px`
      pill.style.height = `${selected.offsetHeight}px`
    }

    placePill()
    pill.style.visibility = 'visible'
    const animation = previous && previous !== selected && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? pill.animate([
        { transform: `translate(${previous.offsetLeft}px, ${previous.offsetTop}px)`, width: `${previous.offsetWidth}px`, height: `${previous.offsetHeight}px` },
        { transform: pill.style.transform, width: pill.style.width, height: pill.style.height },
      ], { duration: 230, easing: 'cubic-bezier(.2,.8,.2,1)' })
      : null
    const observer = new ResizeObserver(placePill)
    observer.observe(nav)
    observer.observe(selected)
    return () => {
      observer.disconnect()
      animation?.cancel()
    }
  }, [activeTab])

  async function handleLogout() {
    await signOut()
    navigate('/')
  }

  function toggleNotifications() {
    if (!notifOpen) refreshLocal()
    setNotifOpen((v) => !v)
  }

  return (
    <div className="min-h-screen bg-cream">
      <header className="sticky top-[var(--back-navigation-height,0px)] z-40 border-b border-accent/30 bg-cream/90 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <Logo to={clubHomeLink} />
            {!guestMeeting && account?.presidentClubs?.length > 1 && <ClubSwitcher account={account} />}
          </div>

          <div className="relative ml-auto flex shrink-0 items-center gap-3">
            <div>
              <button
                type="button"
                onClick={toggleNotifications}
                aria-label="Notifications"
                className="relative flex h-9 w-9 items-center justify-center rounded-full text-ink/60 transition hover:bg-white hover:text-primary"
              >
                <Bell size={19} />
                {unreadCount > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-cream">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 z-20 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-accent/30 bg-white p-2 shadow-lg">
                    <div className="flex items-center justify-between px-2.5 py-1.5">
                      <p className="text-sm font-semibold text-ink">Notifications</p>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markNotificationsRead}
                          className="text-xs font-semibold text-primary hover:underline"
                        >
                          Mark all as read
                        </button>
                      )}
                    </div>
                    {readError && <p role="alert" className="px-2.5 text-xs text-red-700">{readError}</p>}
                    <div className="max-h-80 overflow-y-auto">
                      {notifications.length > 0 ? (
                        notifications.slice(0, 8).map((n) => {
                          const Icon = notificationIcons[n.type] ?? defaultNotificationIcon
                          const Wrapper = n.link ? Link : 'div'
                          return (
                            <Wrapper
                              key={n.id}
                              {...(n.link ? { to: n.link, onClick: () => setNotifOpen(false) } : {})}
                              className="flex gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-cream"
                            >
                              <div
                                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                                  n.read ? 'bg-cream text-ink/40' : 'bg-accent/20 text-primary'
                                }`}
                              >
                                <Icon size={13} />
                              </div>
                              <div className="min-w-0">
                                <p
                                  className={`whitespace-pre-line break-words text-xs leading-snug ${
                                    n.read ? 'text-ink/60' : 'font-medium text-ink'
                                  }`}
                                >
                                  {n.message}
                                </p>
                                <p className="mt-0.5 text-[11px] text-ink/40">{timeAgo(n.time)}</p>
                              </div>
                            </Wrapper>
                          )
                        })
                      ) : (
                        <p className="px-2.5 py-4 text-center text-sm text-ink/50">
                          No notifications yet.
                        </p>
                      )}
                    </div>
                    <Link
                      to={invitation ? invitation.path(invitation.meetingId,'dashboard')+'#notifications' : guestMeeting ? '/invitations#notifications' : '/dashboard#notifications'}
                      onClick={() => setNotifOpen(false)}
                      className="mt-1 block rounded-lg px-2.5 py-2 text-center text-xs font-semibold text-primary hover:bg-cream"
                    >
                      View all on Dashboard
                    </Link>
                  </div>
                </>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="Account menu"
                className="flex items-center gap-1.5 rounded-full py-1 pl-1 pr-2 transition hover:bg-white"
              >
                <Avatar name={account?.name ?? 'Member'} size={32} />
                <span className="hidden items-center gap-1.5 sm:flex">
                  <span className="max-w-28 truncate text-sm font-medium text-ink">
                    {account?.name?.split(' ')[0] ?? 'Member'}
                  </span>
                  {isExcomMember && (
                    <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                      {getDisplayRole(account)}
                    </span>
                  )}
                </span>
                <ChevronDown size={14} className="text-ink/40" />
              </button>

              {menuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-10"
                    onClick={() => setMenuOpen(false)}
                  />
                  <div className="absolute right-0 z-20 mt-2 w-48 rounded-xl border border-accent/30 bg-white p-1.5 shadow-lg">
                    <Link to="/invitations" onClick={()=>setMenuOpen(false)} className="block rounded-lg px-3 py-2 text-sm text-ink hover:bg-cream">My invitations</Link>
                    <Link
                      to="/profile"
                      state={{ memberTab: activeTab }}
                      onClick={() => setMenuOpen(false)}
                      className="block rounded-lg px-3 py-2 text-sm text-ink hover:bg-cream"
                    >
                      My Profile
                    </Link>
                    {!guestMeeting && <Link
                      to="/feedback"
                      state={{ memberTab: activeTab }}
                      onClick={() => setMenuOpen(false)}
                      className="block rounded-lg px-3 py-2 text-sm text-ink hover:bg-cream"
                    >
                      Feedback
                    </Link>}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                    >
                      <LogOut size={14} />
                      Log out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        <nav ref={navigationRef} aria-label="Member navigation" className="relative mx-auto flex max-w-6xl flex-wrap items-center gap-1.5 border-t border-accent/20 px-4 py-3 sm:px-6">
          <span ref={pillRef} aria-hidden="true" className="invisible pointer-events-none absolute top-0 left-0 rounded-full border border-primary-dark bg-primary" />
          {navLinks.map(({ to, label, icon: Icon }) => {
            const active = activeTab === to
            return (
              <Link
                key={to}
                to={to}
                aria-current={active ? (location.pathname === to ? 'page' : 'location') : undefined}
                className={`relative flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'text-cream'
                    : 'text-ink/60 hover:bg-white hover:text-ink'
                }`}
              >
                {active ? <Check size={17} aria-hidden="true" className="shrink-0" /> : <Icon size={17} aria-hidden="true" className="shrink-0" />}
                {label}
              </Link>
            )
          })}
        </nav>
      </header>

      <main>{children}</main>
    </div>
  )
}
