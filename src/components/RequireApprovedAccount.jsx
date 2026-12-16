import LoadingSkeleton from './LoadingSkeleton.jsx'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext.jsx'

export default function RequireApprovedAccount({ children }) {
  const { account, loading } = useAuth()

  if (loading) {
    return (
      <LoadingSkeleton label="Loading your account" />
    )
  }
  if (!account || account.status !== 'approved') {
    return <Navigate to="/login" replace />
  }

  return children
}
