import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext.jsx'
import { getMyMeetingInvitations } from '../lib/meetingGuests.js'
import { groupInvitationsByClub, invitedMeetingPath } from '../lib/invitationNavigation.js'
import PublicNavbar from '../components/PublicNavbar.jsx'

export default function InvitationsPage() {
  const { account, loading: authLoading } = useAuth()
  const email = account?.email
  const [invitations, setInvitations] = useState([])
  const [selectedClub, setSelectedClub] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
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
      <Link to="/" className="text-sm font-semibold text-primary">← Home</Link>
      <h1 className="mt-4 text-2xl font-extrabold text-ink sm:text-3xl">Clubs that have invited you</h1>
      {(authLoading || loading) ? <p className="mt-5 text-sm">Loading invitations…</p> : !account ? <p className="mt-5 text-sm">Sign in to view your club invitations.</p> : error ? <p role="alert" className="mt-5 text-sm text-red-700">{error}</p> : !clubs.length ? <p className="mt-5 text-sm text-ink/60">No club invitations yet.</p> : <div className="mt-6 grid items-start gap-6 md:grid-cols-[minmax(14rem,1fr)_2fr]">
        <section aria-label="Inviting clubs" className="space-y-3">
          {clubs.map((item)=><button key={item.id} type="button" aria-pressed={item.id===club?.id} onClick={()=>setSelectedClub(item.id)} className={`w-full rounded-3xl border bg-white p-5 text-left transition ${item.id===club?.id?'border-primary ring-1 ring-primary':'border-accent/30 hover:border-primary'}`}>
            <h2 className="font-bold text-primary">{item.name}</h2><p className="mt-2 text-sm text-ink/60">{item.meetings.length} meeting invitation{item.meetings.length===1?'':'s'}</p>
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
