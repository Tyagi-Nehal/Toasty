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
  if (pathname.startsWith('/club/')) return approved
    ? { to: '/dashboard', label: 'dashboard' } : { to: '/', label: 'home' }
  if (approved && officerPages.has(pathname)) return { to: '/excom-dashboard', label: 'ExCom dashboard' }
  if (approved) return { to: '/dashboard', label: 'dashboard' }
  return clubHome ?? { to: '/', label: 'home' }
}

// Track only entries seen in this mounted app. A browser history length or
// referrer alone cannot prove Back will stay inside Toasty. Reloads and external
// arrivals therefore use a useful parent page instead of leaving the site.
export function recordAppLocation(history, location, action) {
  const entry = { key: location.key, pathname: location.pathname }
  if (history.entries[history.index]?.key === entry.key) return history
  if (action === 'POP') {
    const index = history.entries.findIndex((item) => item.key === entry.key)
    return index < 0 ? { entries: [entry], index: 0 } : { ...history, index }
  }
  if (action === 'REPLACE' && history.index >= 0) {
    const entries = [...history.entries]
    entries[history.index] = entry
    return { entries, index: history.index }
  }
  const entries = [...history.entries.slice(0, history.index + 1), entry]
  return { entries, index: entries.length - 1 }
}

export function previousAppLocation(history, currentKey, account) {
  if (history.entries[history.index]?.key !== currentKey) return null
  const previous = history.entries[history.index - 1]
  // Returning an approved member to a sign-in redirect creates a navigation loop.
  return account?.status === 'approved' && authPages.has(previous?.pathname) ? null : previous ?? null
}
