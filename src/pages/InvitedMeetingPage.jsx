import { Navigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext.jsx'
import RoleSelectionPage from './RoleSelectionPage.jsx'

export default function InvitedMeetingPage() {
  const { account, loading } = useAuth()
  const { meetingId } = useParams()
  if (loading) return <p className="p-8">Loading invitation…</p>
  if (!account) return <Navigate to="/login" replace />
  return <RoleSelectionPage invitedMeetingId={Number(meetingId) || 0} />
}
