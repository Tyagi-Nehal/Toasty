import LoadingSkeleton from '../components/LoadingSkeleton.jsx'
import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext.jsx'
import { InvitationContext } from '../lib/InvitationContext.jsx'
import { invitedMeetingPath } from '../lib/invitationNavigation.js'
import { getInvitedMeetings } from '../lib/mockRolesStore.js'
import PublicNavbar from '../components/PublicNavbar.jsx'
import RoleSelectionPage from './RoleSelectionPage.jsx'
import MemberDashboard from './MemberDashboard.jsx'
import AgendaPage from './AgendaPage.jsx'
import MinutesPage from './MinutesPage.jsx'
import AttendanceLogPage from './AttendanceLogPage.jsx'
import PhotoMemoriesPage from './PhotoMemoriesPage.jsx'
import InvitedMeetingSummaryPage from './InvitedMeetingSummaryPage.jsx'

export default function InvitedMeetingPage() {
  const { account, loading:authLoading } = useAuth()
  const { meetingId:rawId, view='dashboard' } = useParams()
  const meetingId=Number(rawId)
  const email=account?.email
  const navigate=useNavigate()
  const [meetings,setMeetings]=useState(null)
  const [error,setError]=useState('')
  const refresh=useCallback(()=>getInvitedMeetings().then((data)=>{setMeetings(data);setError('')}).catch((err)=>{setMeetings([]);setError(err.message)}),[])
  useEffect(()=>{
    if(!email)return
    let active=true
    const load=()=>getInvitedMeetings().then((data)=>{if(active){setMeetings(data);setError('')}}).catch((err)=>{if(active){setMeetings([]);setError(err.message)}})
    load();window.addEventListener('focus',load)
    return ()=>{active=false;window.removeEventListener('focus',load)}
  },[email])
  if(!authLoading && !account)return <Navigate to="/login" replace />
  const selected=meetings?.find((meeting)=>meeting.id===meetingId)
  if(authLoading || meetings===null || error || !selected)return <div className="min-h-screen bg-cream"><PublicNavbar /><main className="mx-auto max-w-6xl px-4 py-10"><Link to="/invitations" className="text-sm font-semibold text-primary">← My invitations</Link>{authLoading || meetings === null ? <LoadingSkeleton compact label="Loading invitation" /> : <p role="alert" className="mt-5 text-sm">{error || 'This invitation is unavailable or has been revoked.'}</p>}</main></div>
  const clubMeetings=meetings.filter((meeting)=>meeting.clubId===selected.clubId)
  const context={meetingId,view,clubId:selected.clubId,clubName:selected.clubName,meetings:clubMeetings,refresh,
    path:(id=meetingId,tab=view)=>invitedMeetingPath(id,tab),
    select:(id)=>navigate(invitedMeetingPath(id,view)),
  }
  const pages={dashboard:<MemberDashboard />,roles:<RoleSelectionPage invitedMeetingId={meetingId} />,agenda:<AgendaPage />,
    minutes:<MinutesPage />,attendance:<AttendanceLogPage />,photos:<PhotoMemoriesPage />,
    achievements:<InvitedMeetingSummaryPage kind="achievements" />,pathways:<InvitedMeetingSummaryPage kind="pathways" />}
  if(!pages[view])return <Navigate to={invitedMeetingPath(meetingId)} replace />
  return <InvitationContext.Provider value={context}><div key={`${meetingId}-${view}`}>{pages[view]}</div></InvitationContext.Provider>
}
