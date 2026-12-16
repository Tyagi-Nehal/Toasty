import { useLayoutEffect, useRef, useState } from 'react'
import { BookOpen, History, LayoutGrid, Trophy, Users } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext.jsx'
import { getDisplayRole } from '../lib/mockAuth.js'
import AccountMenu from './AccountMenu.jsx'
import Logo from './Logo.jsx'
import MemberNavigation from './MemberNavigation.jsx'
import { HeaderBackButton } from './PageBackNavigation.jsx'

const defaultClub = '/club/mahe-bengaluru-toastmasters-club'
const sectionLinks = [
  { id: 'our-story', label: 'Our Story', icon: BookOpen },
  { id: 'achievements', label: 'Achievements', icon: Trophy },
]
const pageLinks = [
  { to: '/mentors', label: 'Meet Our Mentors', icon: Users },
  { to: '/excom', label: 'Meet Our ExCom', icon: LayoutGrid },
  { to: '/past-excom', label: 'Meet Our Past ExCom', icon: History },
]

export default function PublicNavbar({ showClubLinks = false, showMemberPageLinks = false }) {
  const { account, loading } = useAuth()
  const { pathname, hash, state } = useLocation()
  const headerRef = useRef(null)
  const onClubHome = pathname.startsWith('/club/')
  const clubPath = onClubHome ? pathname : state?.clubPath ?? defaultClub
  const [visibleSection, setVisibleSection] = useState(hash.slice(1))
  const links = [
    ...sectionLinks.map(({ id, ...link }) => ({ ...link, to: `${clubPath}#${id}` })),
    ...pageLinks.map((link) => ({ ...link, state: { clubPath } })),
  ]

  useLayoutEffect(() => {
    if (!showMemberPageLinks || !onClubHome) return
    const header = headerRef.current
    const page = header.parentElement
    let frame

    function update() {
      const headerBottom = Math.ceil(header.getBoundingClientRect().bottom)
      page.style.setProperty('--club-anchor-offset', `${headerBottom + 12}px`)
      const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
      let current = ''
      for (const { id } of sectionLinks) {
        const section = document.getElementById(id)
        if (!section) continue
        const { top, bottom } = section.getBoundingClientRect()
        if (top <= headerBottom + 16 || (atBottom && top < window.innerHeight && bottom > headerBottom)) current = id
      }
      setVisibleSection(current)
    }

    function scheduleUpdate() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    }

    update()
    const observer = new ResizeObserver(scheduleUpdate)
    observer.observe(header)
    observer.observe(document.body)
    window.addEventListener('scroll', scheduleUpdate, { passive: true })
    window.addEventListener('resize', scheduleUpdate)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('scroll', scheduleUpdate)
      window.removeEventListener('resize', scheduleUpdate)
      page.style.removeProperty('--club-anchor-offset')
    }
  }, [onClubHome, pathname, showMemberPageLinks])

  return (
    <header ref={headerRef} className="sticky top-[var(--back-navigation-height,0px)] z-40 border-b border-accent/30 bg-cream/90 backdrop-blur print:hidden">
      <div className="relative mx-auto flex min-h-16 max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 sm:px-6">
        {account ? <HeaderBackButton compact /> : <Logo />}
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          {showClubLinks && (
            <Link to="/register-club"
              className="rounded-full border border-primary px-3 py-2 text-xs font-semibold text-primary transition hover:bg-primary hover:text-cream sm:px-4 sm:text-sm">
              Register your Club
            </Link>
          )}
          {account ? (
            <>
              <AccountMenu account={account} role={account.excomRoles?.length ? getDisplayRole(account) : undefined} />
              <Logo />
            </>
          ) : !loading && <Link to="/login" className="text-sm font-semibold text-primary">Sign in</Link>}
        </div>
      </div>
      {showMemberPageLinks && <MemberNavigation
        label="Club navigation"
        links={links}
        activeTab={onClubHome ? (visibleSection && `${clubPath}#${visibleSection}`) : pathname}
      />}
    </header>
  )
}
