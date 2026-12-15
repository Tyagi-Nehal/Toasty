import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { useAuth } from '../lib/AuthContext.jsx'

export default function PublicSignOutButton({ className, showIcon = false }) {
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState('')

  async function handleSignOut() {
    setSigningOut(true)
    setError('')
    try {
      await signOut()
      navigate('/')
    } catch (err) {
      setError(err.message || 'Could not sign out. Please try again.')
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <>
      <button type="button" disabled={signingOut} onClick={handleSignOut} className={className}>
        {showIcon && <LogOut size={18} aria-hidden="true" />}
        {signingOut ? 'Signing out…' : 'Sign out'}
      </button>
      {error && <p role="alert" className="rounded-lg bg-cream px-3 py-2 text-sm text-red-700">{error}</p>}
    </>
  )
}
