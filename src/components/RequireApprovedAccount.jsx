import ProtectedPageSkeleton from './ProtectedPageSkeleton.jsx'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext.jsx'

export default function RequireApprovedAccount({ children, fallback }) {
  const { account, loading } = useAuth()

  if (loading) {
    return (
      fallback ?? <ProtectedPageSkeleton />
    )
  }
  if (!account || account.status !== 'approved') {
    return <Navigate to="/login" replace />
  }

  return children
}
