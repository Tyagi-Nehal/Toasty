import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'

export default function MemberNavigation({ links, activeTab, label = 'Member navigation' }) {
  const location = useLocation()
  const [compact, setCompact] = useState(false)
  const [openAt, setOpenAt] = useState(null)
  const open = compact && openAt === location.key
  const navRef = useRef(null)
  const rowRef = useRef(null)
  const pillRef = useRef(null)
  const triggerRef = useRef(null)
  const menuId = useId()
  const selected = links.find(({ to }) => to === activeTab)
  const SelectedIcon = selected?.icon

  useLayoutEffect(() => {
    const nav = navRef.current
    const row = rowRef.current
    const pill = pillRef.current

    function update() {
      setCompact(row.getBoundingClientRect().width > nav.clientWidth)
      const current = row.querySelector('[aria-current]')
      if (!current) {
        pill.style.visibility = 'hidden'
        return
      }
      pill.style.transform = `translate3d(${current.offsetLeft}px, ${current.offsetTop}px, 0)`
      pill.style.width = `${current.offsetWidth}px`
      pill.style.height = `${current.offsetHeight}px`
      pill.style.visibility = 'visible'
    }

    update()
    const observer = new ResizeObserver(update)
    observer.observe(nav)
    observer.observe(row)
    return () => observer.disconnect()
  }, [activeTab])

  useEffect(() => {
    if (!compact) setOpenAt(null)
  }, [compact])

  useEffect(() => {
    if (!open) return
    function handleOutside(event) {
      if (!navRef.current?.contains(event.target)) setOpenAt(null)
    }
    document.addEventListener('pointerdown', handleOutside)
    document.addEventListener('focusin', handleOutside)
    return () => {
      document.removeEventListener('pointerdown', handleOutside)
      document.removeEventListener('focusin', handleOutside)
    }
  }, [open])

  function currentPage(to) {
    return to === activeTab ? (location.pathname === to ? 'page' : 'location') : undefined
  }

  return (
    <nav aria-label={label} className="mx-auto max-w-6xl border-t border-accent/20"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return
        event.preventDefault()
        setOpenAt(null)
        triggerRef.current?.focus()
      }}>
      <div ref={navRef} className="relative mx-4 py-3 sm:mx-6">
        <div className={compact ? 'pointer-events-none absolute inset-x-0 top-3 overflow-hidden opacity-0' : ''}>
          <div ref={rowRef} inert={compact} aria-hidden={compact || undefined}
            className="relative flex w-max items-center gap-1.5 whitespace-nowrap">
            <span ref={pillRef} aria-hidden="true"
              className="invisible pointer-events-none absolute top-0 left-0 rounded-full border border-primary-dark bg-primary motion-safe:transition-[transform,width,height] motion-safe:duration-250 motion-safe:ease-out" />
            {links.map(({ to, label, icon: Icon, state }) => (
              <Link key={to} to={to} state={state} aria-current={currentPage(to)}
                className={`relative flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${to === activeTab ? 'text-cream' : 'text-ink/60 hover:bg-white hover:text-ink'}`}>
                <Icon size={17} aria-hidden="true" className="shrink-0" />
                {label}
              </Link>
            ))}
          </div>
        </div>

        {compact && (
          <>
            <button ref={triggerRef} type="button" aria-expanded={open} aria-controls={menuId}
              onClick={() => setOpenAt(open ? null : location.key)}
              className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-primary/40 bg-white px-3 py-1.5 text-left text-sm font-semibold text-ink shadow-sm shadow-primary/10 hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:max-w-xs">
              {SelectedIcon && <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <SelectedIcon size={17} aria-hidden="true" />
              </span>}
              <span className="min-w-0 flex-1 truncate">{selected?.label ?? 'Navigate'}</span>
              <span className="sr-only">Open navigation</span>
              <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-primary motion-safe:transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            <ul id={menuId} hidden={!open}
              className="absolute inset-x-0 z-30 mt-2 max-h-[min(55dvh,30rem)] space-y-1 overflow-y-auto overscroll-contain rounded-2xl border border-accent/40 bg-cream p-2 shadow-lg shadow-ink/15 sm:max-w-xs">
              {links.map(({ to, label, icon: Icon, state }) => {
                const active = to === activeTab
                return (
                  <li key={to}>
                    <Link to={to} state={state} aria-current={currentPage(to)} onClick={() => {
                        setOpenAt(null)
                        triggerRef.current?.focus()
                      }}
                      className={`flex min-h-11 items-center gap-3 rounded-xl border px-2.5 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary ${active
                        ? 'border-primary/45 bg-primary/10 font-semibold text-primary-dark'
                        : 'border-transparent text-ink/80 hover:border-accent/30 hover:bg-white'}`}>
                      <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${active ? 'bg-primary text-white' : 'bg-white text-primary'}`}>
                        <Icon size={17} aria-hidden="true" />
                      </span>
                      {label}
                      {active && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>
    </nav>
  )
}
