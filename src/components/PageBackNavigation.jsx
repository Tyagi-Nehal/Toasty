import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { ArrowLeft, Home, LayoutDashboard } from 'lucide-react'
import { useAuth } from '../lib/AuthContext.jsx'
import { pageFallback, previousAppLocation, recordAppLocation } from '../lib/pageNavigation.js'

export default function PageBackNavigation() {
  const location = useLocation()
  const navigate = useNavigate()
  const action = useNavigationType()
  const { account } = useAuth()
  const [history, setHistory] = useState({ entries: [], index: -1 })

  useEffect(() => {
    setHistory((previous) => recordAppLocation(previous, location, action))
  }, [location, action])

  if (location.pathname === '/') return null

  const previous = previousAppLocation(history, location.key, account)
  const fallback = pageFallback(location.pathname, account)
  const approved = account?.status === 'approved'
  const home = approved ? '/dashboard' : '/'
  const HomeIcon = approved ? LayoutDashboard : Home

  return (
    <nav aria-label="Back navigation" className="sticky top-0 z-50 border-b border-accent/20 bg-cream print:hidden">
      <div className="mx-auto flex h-[60px] max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
        <button
          type="button"
          onClick={() => previous ? navigate(-1) : navigate(fallback.to, { replace: true })}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold text-primary transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <ArrowLeft size={18} aria-hidden="true" />
          {previous ? 'Back' : `Back to ${fallback.label}`}
        </button>
        {location.pathname !== home && (previous || fallback.to !== home) && (
          <Link to={home} className="hidden min-h-11 items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-ink/70 transition hover:bg-white hover:text-primary sm:inline-flex">
            <HomeIcon size={17} aria-hidden="true" />
            {approved ? 'My dashboard' : 'Home'}
          </Link>
        )}
      </div>
    </nav>
  )
}
