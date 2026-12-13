import { useEffect, useEffectEvent } from 'react'
import { getAgenda } from './mockAgendaStore.js'

export function useAgendaDetailsUpdates(meetingId, onUpdate) {
  const receive = useEffectEvent(onUpdate)

  useEffect(() => {
    if (!meetingId) return
    let active = true
    let pending = false
    async function refresh() {
      if (pending || document.hidden) return
      pending = true
      try {
        const agenda = await getAgenda(meetingId)
        if (active && agenda) receive(agenda)
      } catch {
        // Leave the last loaded details visible and retry on the next refresh.
      } finally {
        pending = false
      }
    }
    const timer = window.setInterval(refresh, 5000)
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [meetingId])
}
