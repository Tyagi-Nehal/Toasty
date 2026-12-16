import { createContext, useContext, useLayoutEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { ArrowLeft, Home } from 'lucide-react'
import { useAuth } from '../lib/AuthContext.jsx'
import { pageFallback, previousAppLocation, readAppHistory, recordAppLocation, saveAppHistory } from '../lib/pageNavigation.js'

const BackContext = createContext(null)

function sessionStorageForHistory() {
  try {
    return globalThis.sessionStorage
  } catch {
    return undefined
  }
}

export function PageHistoryProvider({ children }) {
  const location = useLocation()
  const navigate = useNavigate()
  const action = useNavigationType()
  const { account } = useAuth()
  const [savedHistory, setSavedHistory] = useState(() => readAppHistory(sessionStorageForHistory()))
  const browserState = globalThis.window?.history.state
  const routeKey = browserState?.key ?? 'default'
  const position = routeKey === location.key && Number.isInteger(browserState?.idx) ? browserState.idx : undefined
  const history = recordAppLocation(savedHistory, location, action, position)

  useLayoutEffect(() => {
    if (history === savedHistory) return
    saveAppHistory(sessionStorageForHistory(), history)
    setSavedHistory(history)
  }, [history, savedHistory])

  const previous = previousAppLocation(history, location.key, account)
  const current = history.entries[history.index]
  const fallback = pageFallback(location.pathname, account)
  const back = location.pathname === '/' ? null : {
    showHome: Boolean(previous) || fallback.to !== '/',
    go: () => previous ? navigate(previous.position - current.position) : navigate(fallback.to, { replace: true }),
  }

  return <BackContext.Provider value={back}>{children}</BackContext.Provider>
}

export function HeaderBackButton({ compact = false }) {
  const back = useContext(BackContext)
  if (!back) return null

  return (
    <nav aria-label="Back navigation" className="shrink-0">
      <button type="button" onClick={back.go}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-primary transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
        <ArrowLeft size={18} aria-hidden="true" />
        <span className={compact ? 'sr-only sm:not-sr-only' : undefined}>Back</span>
      </button>
    </nav>
  )
}

export default function PageBackNavigation() {
  const back = useContext(BackContext)
  if (!back) return null

  return (
    <div className="sticky top-0 z-50 border-b border-accent/20 bg-cream print:hidden">
      <div className="mx-auto flex h-[60px] max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
        <HeaderBackButton />
        {back.showHome && <Link to="/" className="hidden min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-ink/70 transition hover:bg-white hover:text-primary sm:inline-flex">
          <Home size={17} aria-hidden="true" />
          Home
        </Link>}
      </div>
    </div>
  )
}
