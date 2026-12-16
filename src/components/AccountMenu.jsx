import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import Avatar from './Avatar.jsx'
import { accountLandingPath } from '../lib/pageNavigation.js'
import PublicSignOutButton from './PublicSignOutButton.jsx'

const optionClass = 'block rounded-lg px-3 py-2 text-sm text-ink hover:bg-cream focus-visible:outline-2 focus-visible:outline-primary'

export default function AccountMenu({ account, role, memberTab, invitedDashboard }) {
  const location = useLocation()
  const [openAt, setOpenAt] = useState(null)
  const open = openAt === location.key
  const root = useRef(null)
  const trigger = useRef(null)
  const menuId = useId()
  const approved = account.status === 'approved'
  const landing = accountLandingPath(account)
  const dashboard = landing === '/dashboard' ? landing : invitedDashboard ?? landing
  const canEditProfile = approved || account.status === 'guest'

  useEffect(() => {
    if (!open) return
    function closeOutside(event) {
      if (!root.current?.contains(event.target)) setOpenAt(null)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
    }
  }, [open])

  function closeMenu() {
    setOpenAt(null)
    trigger.current?.focus()
  }

  return (
    <div ref={root} className="relative" onKeyDown={(event) => {
      if (event.key === 'Escape' && open) {
        event.preventDefault()
        closeMenu()
      }
    }}>
      <button ref={trigger} type="button" onClick={() => setOpenAt(open ? null : location.key)}
        aria-label="Account menu" aria-controls={menuId} aria-expanded={open}
        className={`flex min-h-11 items-center gap-1.5 rounded-full border px-1.5 transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${open ? 'border-primary/40 bg-primary/10' : 'border-transparent'}`}>
        <Avatar name={account.name ?? 'Member'} size={32} />
        <span className="hidden max-w-28 truncate text-sm font-medium text-ink sm:block">{account.name?.split(' ')[0]}</span>
        {role && <span className="hidden rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary sm:inline">{role}</span>}
        <ChevronDown size={14} className={`motion-safe:transition-transform ${open ? 'rotate-180 text-primary' : 'text-ink/50'}`} aria-hidden="true" />
      </button>
      <div id={menuId} hidden={!open} className="absolute right-0 top-full z-40 mt-2 w-52 max-w-[calc(100vw-9rem)] rounded-xl sm:max-w-none border border-accent/30 bg-white p-1.5 shadow-lg">
        <Link to="/invitations" onClick={closeMenu} className={optionClass}>My invitations</Link>
        <Link to={dashboard} onClick={closeMenu} className={optionClass}>My dashboard</Link>
        {canEditProfile && <Link to="/profile" state={{ memberTab }} onClick={closeMenu} className={optionClass}>My profile</Link>}
        {approved && <Link to="/feedback" state={{ memberTab }} onClick={closeMenu} className={optionClass}>Feedback</Link>}
        <PublicSignOutButton showIcon className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-red-700 disabled:opacity-60" />
      </div>
    </div>
  )
}
