import { useCallback, useEffect, useState } from 'react'
import { getNotifications, markAllRead } from './mockNotificationsStore.js'
import { supabase } from './supabaseClient.js'

const changedEvent = 'toasty:agenda-notifications-changed'

export function useMemberNotifications(clubId, enabled) {
  const [local, setLocal] = useState(() => enabled ? getNotifications() : [])
  const [agenda, setAgenda] = useState([])
  const [readError, setReadError] = useState('')
  const refreshLocal = useCallback(() => setLocal(enabled ? getNotifications() : []), [enabled])

  useEffect(() => {
    if (!enabled || !clubId) return
    let active = true
    let pending = false
    async function refresh() {
      if (pending || document.hidden) return
      pending = true
      refreshLocal()
      try {
        const { data, error } = await supabase
          .from('agenda_notifications')
          .select('id,meeting_id,message,created_at,read')
          .eq('club_id', clubId)
          .order('id', { ascending: false })
          .limit(30)
        if (active && !error) setAgenda((data ?? []).map((row) => ({
          id: `agenda-${row.id}`,
          agendaId: row.id,
          type: 'agenda_updated',
          message: row.message,
          link: `/agenda?meeting=${row.meeting_id}`,
          time: row.created_at,
          read: row.read,
        })))
      } finally {
        pending = false
      }
    }
    refresh()
    const timer = window.setInterval(refresh, 10000)
    window.addEventListener(changedEvent, refresh)
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener(changedEvent, refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [clubId, enabled, refreshLocal])

  async function markNotificationsRead() {
    setReadError('')
    markAllRead()
    refreshLocal()
    const unread = agenda.filter((item) => !item.read).map((item) => item.agendaId)
    if (unread.length) {
      const { error } = await supabase.from('agenda_notifications').update({ read: true })
        .eq('club_id', clubId).in('id', unread)
      if (error) {
        setReadError('Could not mark the agenda notifications as read. Try again.')
        return
      }
      setAgenda((current) => current.map((item) => unread.includes(item.agendaId) ? { ...item, read: true } : item))
    }
    window.dispatchEvent(new Event(changedEvent))
  }

  return {
    notifications: enabled ? [...agenda, ...local].sort((a, b) => Date.parse(b.time) - Date.parse(a.time)) : [],
    markNotificationsRead,
    refreshLocal,
    readError,
  }
}
