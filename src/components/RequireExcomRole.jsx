import LoadingSkeleton from './LoadingSkeleton.jsx'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext.jsx'
import { hasExcomRole } from '../lib/mockAuth.js'

export default function RequireExcomRole({ role, children }) {
  const { account, loading } = useAuth()

  if (loading) {
    return (
      <LoadingSkeleton label="Loading your account" />
    )
  }
  if (!account || account.status !== 'approved') {
    return <Navigate to="/login" replace />
  }
  if (!hasExcomRole(role)) {
    return <Navigate to="/dashboard" replace />
  }

  return children
}
