export const officerPages = new Set([
  '/register-excom', '/excom-deductions', '/feedback-inbox', '/role-management',
  '/pathway-progress', '/agenda-editor', '/club-configurations', '/assign-mentors', '/manage-pathways',
  '/attendance', '/mom', '/poll-editor', '/approvals', '/renewals',
  '/photo-upload', '/manage-mentors',
])

export function memberNavSection(pathname, originatingTab) {
  const section = '/' + pathname.split('/')[1]
  if (officerPages.has(section)) return '/excom-dashboard'
  if (section === '/profile' || section === '/feedback') return originatingTab ?? '/dashboard'
  if (section === '/poll') return '/dashboard'
  return section
}

export function accountLandingPath(account) {
  return account.status === 'approved' && account.clubId ? '/dashboard' : '/invitations'
}

const authPages = new Set(['/login', '/signup', '/founder-login'])

export function pageFallback(pathname, account) {
  const approved = account?.status === 'approved'
  const clubHome = account?.clubId ? { to: `/club/${account.clubId}`, label: 'club home' } : null
  if (pathname === '/club-configurations/agenda-defaults' && approved) return { to: '/club-configurations', label: 'Club Configurations' }
  if (pathname.startsWith('/invited-meetings/')) return { to:'/invitations', label:'My invitations' }
  if (pathname==='/invitations') return {to:'/',label:'home'}
  if (pathname === '/register-president') return { to: '/register-club', label: 'club registration' }
  if (['/register-club', '/founder-login', '/club-review'].includes(pathname)) {
    return { to: '/', label: 'home' }
  }
  if (pathname === '/dashboard') return clubHome ?? { to: '/', label: 'home' }
  if (pathname.startsWith('/club/')) return { to: '/', label: 'home' }
  if (approved && officerPages.has(pathname)) return { to: '/excom-dashboard', label: 'ExCom dashboard' }
  if (approved) return { to: '/dashboard', label: 'dashboard' }
  return clubHome ?? { to: '/', label: 'home' }
}

const appHistoryKey = 'toasty.app-history.v1'
const maxHistoryEntries = 100

export function readAppHistory(storage) {
  try {
    const saved = JSON.parse(storage?.getItem(appHistoryKey) ?? 'null')
    if (Array.isArray(saved?.entries) && Number.isInteger(saved.index)
      && saved.index >= 0 && saved.index < saved.entries.length
      && saved.entries.every((entry) => typeof entry?.key === 'string'
        && typeof entry.pathname === 'string' && Number.isInteger(entry.position))) {
      return saved
    }
  } catch {
    // Storage can be unavailable in private or embedded browsers.
  }
  return { entries: [], index: -1 }
}

export function saveAppHistory(storage, history) {
  try {
    storage?.setItem(appHistoryKey, JSON.stringify(history))
  } catch {
    // The in-memory history still works during this page visit.
  }
}

// A router key identifies an entry across reloads. Its native position
// confirms that a previous tracked entry is still one browser step away.
export function recordAppLocation(history, location, action, position) {
  const active = history.entries[history.index]
  const entry = {
    key: location.key,
    pathname: location.pathname,
    position: position ?? (active ? active.position + (action === 'PUSH' ? 1 : 0) : 0),
  }
  const matches = (candidate) => candidate?.key === entry.key && candidate.pathname === entry.pathname
    && (position == null || candidate.position === position)
  if (matches(active)) return history
  if (action === 'POP') {
    const index = history.entries.findIndex(matches)
    return index < 0 ? { entries: [entry], index: 0 } : { ...history, index }
  }
  if (!active) return { entries: [entry], index: 0 }
  if (action === 'REPLACE' && entry.position === active.position) {
    const entries = [...history.entries]
    entries[history.index] = entry
    return { entries, index: history.index }
  }
  if (action !== 'PUSH' || entry.position !== active.position + 1) return { entries: [entry], index: 0 }

  const entries = [...history.entries.slice(0, history.index + 1), entry].slice(-maxHistoryEntries)
  return { entries, index: entries.length - 1 }
}

export function previousAppLocation(history, currentKey, account) {
  const current = history.entries[history.index]
  if (current?.key !== currentKey) return null

  let position = current.position
  for (let i = history.index - 1; i >= 0; i -= 1) {
    const entry = history.entries[i]
    position -= 1
    if (entry.position !== position) return null
    // Older club section links added separate entries for each anchor.
    // The header Back button returns to the page that opened the club.
    if (current.pathname.startsWith('/club/') && entry.pathname === current.pathname) continue
    // Skip sign-in routes that would immediately redirect the current account.
    if (account && entry.pathname === '/login') continue
    if (['approved', 'guest'].includes(account?.status) && authPages.has(entry.pathname)) continue
    return entry
  }

  return null
}
