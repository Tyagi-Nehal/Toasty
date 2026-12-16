import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

export default function NavigationScroll() {
  const { key, pathname, search, hash } = useLocation()
  const action = useNavigationType()
  const positions = useRef(new Map())
  const previous = useRef(null)

  useLayoutEffect(() => {
    const original = window.history.scrollRestoration
    window.history.scrollRestoration = 'manual'
    return () => { window.history.scrollRestoration = original }
  }, [])

  useLayoutEffect(() => {
    const page = pathname + search
    const saved = positions.current.get(key)
    const target = saved ?? (!hash ? positions.current.get(page) : undefined)
    const samePage = previous.current === pathname
    previous.current = pathname
    let observer
    let timeout
    let restoring = false

    function remember() {
      if (restoring) return
      const position = { top: window.scrollY, left: window.scrollX }
      positions.current.set(key, position)
      positions.current.set(page, position)
    }

    function stopRestoring() {
      observer?.disconnect()
      clearTimeout(timeout)
      restoring = false
    }

    function restore() {
      const anchor = !target && hash && document.getElementById(hash.slice(1))
      if (anchor) {
        anchor.scrollIntoView({ behavior: 'instant' })
        stopRestoring()
      } else if (target) {
        window.scrollTo({ ...target, behavior: 'instant' })
        if (Math.abs(window.scrollY - target.top) < 2) stopRestoring()
      } else if (!hash) {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
        stopRestoring()
      }
    }

    if (!(samePage && action === 'REPLACE' && !hash)) {
      restoring = true
      observer = new ResizeObserver(restore)
      observer.observe(document.body)
      timeout = setTimeout(stopRestoring, 5000)
      restore()
    }
    remember()
    window.addEventListener('scroll', remember, { passive: true })
    window.addEventListener('wheel', stopRestoring, { passive: true })
    window.addEventListener('touchstart', stopRestoring, { passive: true })
    return () => {
      stopRestoring()
      window.removeEventListener('scroll', remember)
      window.removeEventListener('wheel', stopRestoring)
      window.removeEventListener('touchstart', stopRestoring)
    }
  }, [action, hash, key, pathname, search])

  return null
}
