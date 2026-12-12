import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext.jsx'
import { getMyMeetingInvitations } from '../lib/meetingGuests.js'

export default function MeetingInvitations() {
  const { account } = useAuth()
  const email = account?.email
  const [invitations, setInvitations] = useState([])
  const [error, setError] = useState('')
  useEffect(() => {
    if (!email) { setInvitations([]); return }
    let active=true
    getMyMeetingInvitations().then((data)=>{if(active){setInvitations(data);setError('')}}).catch((err)=>{if(active)setError(err.message)})
    return ()=>{active=false}
  }, [email])
  if (!account || (!invitations.length && !error)) return null
  return <section id="invitations" className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
    <h2 className="text-2xl font-bold text-ink">Your meeting invitations</h2>
    <p className="mt-2 text-sm text-ink/60">Signed in as {account.email}. Invitations give access to the listed meetings.</p>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    <div className="mt-4 grid gap-4 sm:grid-cols-2">{invitations.map((invitation)=><Link key={invitation.meeting_id} to={`/invited-meetings/${invitation.meeting_id}`} className="rounded-3xl border border-accent/30 bg-white p-5 transition hover:border-primary">
      <p className="font-bold text-primary">{invitation.club_name}</p>
      <h3 className="mt-2 font-semibold text-ink">{invitation.meeting_label}</h3>
      <p className="mt-1 text-sm text-ink/60">{invitation.meeting_date} · {invitation.meeting_time} · {invitation.timezone}</p>
      <p className="mt-3 text-sm font-semibold text-primary">{invitation.cancelled?'Meeting cancelled':'View meeting roles →'}</p>
    </Link>)}</div>
  </section>
}
