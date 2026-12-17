import LoadingSkeleton from '../components/LoadingSkeleton.jsx'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, Check } from 'lucide-react'
import { useMemberNotifications } from '../lib/useMemberNotifications.js'
import { useAuth } from '../lib/AuthContext.jsx'
import { getMyMeetingInvitations } from '../lib/meetingGuests.js'
import { groupInvitationsByClub, invitedMeetingPath } from '../lib/invitationNavigation.js'
import PublicNavbar from '../components/PublicNavbar.jsx'
import PendingApprovalNotice from '../components/PendingApprovalNotice.jsx'

export default function InvitationsPage() {
  const { account, loading: authLoading } = useAuth()
  const email = account?.email
  const [invitations, setInvitations] = useState([])
  const [selectedClub, setSelectedClub] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const { notifications, markNotificationRead, markNotificationsRead, readError } = useMemberNotifications({
    enabled: Boolean(email),
    email,
    invitedMeetingIds: invitations.map((meeting) => meeting.meeting_id),
  })
  useEffect(()=>{
    if (!email) { setInvitations([]); setLoading(false); return }
    let active=true
    setLoading(true)
    getMyMeetingInvitations().then((data)=>{if(active){setInvitations(data);setError('')}})
      .catch((err)=>{if(active){setError(err.message);setInvitations([])}}).finally(()=>{if(active)setLoading(false)})
    return ()=>{active=false}
  },[email])
  const clubs=groupInvitationsByClub(invitations)
  const club=clubs.find((item)=>item.id===selectedClub) ?? clubs[0]
  return <div className="min-h-screen bg-cream">
    <PublicNavbar />
    <main id="invitations" className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Clubs that have invited you</h1>
      {!authLoading && account?.status === 'pending' && <div className="mt-6 rounded-3xl border border-accent/30 bg-white p-5"><PendingApprovalNotice email={email} /></div>}
      {notifications.length > 0 && <section id="notifications" aria-label="Invited meeting notifications" className="mt-6 scroll-mt-24 rounded-3xl border border-accent/30 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-bold text-ink"><Bell size={16} className="text-primary" />Notifications</h2>
          {notifications.some((notice) => !notice.read) && <button type="button" onClick={markNotificationsRead} className="text-xs font-semibold text-primary hover:underline">Mark all as read</button>}
        </div>
        {readError && <p role="alert" className="mt-2 text-xs text-red-700">{readError}</p>}
        <ul className="mt-3 max-h-72 space-y-1 overflow-y-auto">
          {notifications.map((notice) => <li key={notice.id}>
            <Link to={notice.link} onClick={() => markNotificationRead(notice)} className={`block rounded-xl px-3 py-2 text-sm hover:bg-cream ${notice.read ? 'text-ink/60' : 'font-semibold text-ink'}`}>
              <p className="whitespace-pre-line break-words">{notice.message}</p>
              <time dateTime={notice.time} className="mt-1 block text-xs font-normal text-ink/50">{new Date(notice.time).toLocaleString()}</time>
            </Link>
          </li>)}
        </ul>
      </section>}
      {(authLoading || loading) ? <LoadingSkeleton compact spacing="mt-6" label="Loading invitations">
        <div className="grid items-start gap-6 md:grid-cols-[minmax(14rem,1fr)_2fr]">
          <div className="space-y-3">
            {[0, 1].map((club) => <div key={club} className="space-y-2 rounded-3xl border border-accent/30 bg-white p-5">
              <div className="skeleton-shimmer h-6 w-4/5 rounded" /><div className="skeleton-shimmer h-5 w-28 rounded" />
            </div>)}
          </div>
          <div className="space-y-4">
            <div className="skeleton-shimmer h-7 w-1/2 rounded" /><div className="skeleton-shimmer h-5 w-3/4 rounded" />
            {[0, 1].map((meeting) => <div key={meeting} className="rounded-3xl border border-accent/30 bg-white p-5">
              <div className="skeleton-shimmer h-6 w-28 rounded" /><div className="skeleton-shimmer mt-2 h-5 w-44 rounded" /><div className="skeleton-shimmer mt-3 h-5 w-24 rounded" />
            </div>)}
          </div>
        </div>
      </LoadingSkeleton> : !account ? <p className="mt-5 text-sm">Sign in to view your club invitations.</p> : error ? <p role="alert" className="mt-5 text-sm text-red-700">{error}</p> : !clubs.length ? <p className="mt-5 text-sm text-ink/60">No club invitations yet.</p> : <div className="mt-6 grid items-start gap-6 md:grid-cols-[minmax(14rem,1fr)_2fr]">
        <section aria-label="Inviting clubs" className="space-y-3">
          {clubs.map((item)=><button key={item.id} type="button" aria-pressed={item.id===club?.id} onClick={()=>setSelectedClub(item.id)} className={`w-full rounded-3xl border p-5 text-left transition ${item.id===club?.id?'border-primary bg-primary/10 ring-1 ring-primary':'border-accent/30 bg-white hover:border-primary'}`}>
            <h2 className="flex items-center justify-between gap-2 font-bold text-primary">{item.name}{item.id === club?.id && <Check size={18} aria-hidden="true" />}</h2><p className="mt-2 text-sm text-ink/60">{item.meetings.length} meeting invitation{item.meetings.length===1?'':'s'}</p>
          </button>)}
        </section>
        <section aria-label="Invited meetings" className="space-y-4">
          <h2 className="text-lg font-bold text-ink">{club.name} · Invited meetings</h2>
          <p className="text-sm text-ink/60">Past and future meetings you have been invited to.</p>
          {club.meetings.map((meeting)=><Link key={meeting.meeting_id} to={invitedMeetingPath(meeting.meeting_id)} className="block rounded-3xl border border-accent/30 bg-white p-5 transition hover:border-primary">
            <h3 className="font-bold text-ink">{meeting.meeting_label}</h3>
            <p className="mt-2 text-sm text-ink/60">{meeting.meeting_date} · {meeting.meeting_time} · {meeting.timezone}</p>
            <p className="mt-3 text-sm font-semibold text-primary">{meeting.cancelled?'Meeting cancelled · View details →':'Open meeting →'}</p>
          </Link>)}
        </section>
      </div>}
    </main>
  </div>
}
