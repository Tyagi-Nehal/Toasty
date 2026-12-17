import { useCallback, useEffect, useState } from 'react'
import { getNotifications, markAllRead } from './mockNotificationsStore.js'
import { invitedMeetingPath } from './invitationNavigation.js'
import { supabase } from './supabaseClient.js'

const changedEvent = 'toasty:agenda-notifications-changed'

export function useMemberNotifications({ clubId, enabled, invitedMeetingIds = null }) {
  const invited = invitedMeetingIds !== null
  const invitationScope = invitedMeetingIds?.join(',') ?? ''
  const scope = invited ? `invited:${invitationScope}` : `club:${clubId}`
  const withLocal = enabled && !invited
  const [local, setLocal] = useState(() => withLocal ? getNotifications() : [])
  const [inbox, setInbox] = useState(null)
  const [readError, setReadError] = useState('')
  const agenda = inbox?.scope === scope ? inbox.items : []
  const refreshLocal = useCallback(() => setLocal(withLocal ? getNotifications() : []), [withLocal])

  useEffect(() => {
    if (!enabled || (invited ? !invitationScope : !clubId)) return
    let active = true
    let pending = false
    async function refresh() {
      if (pending || document.hidden) return
      pending = true
      refreshLocal()
      try {
        let query = supabase.from('agenda_notifications')
          .select('id,meeting_id,kind,message,created_at,read')
        if (invited) query = query.in('meeting_id', invitationScope.split(',')).not('guest_invitation_id', 'is', null)
        else query = query.eq('club_id', clubId)
        const { data, error } = await query.order('id', { ascending: false }).limit(30)
        if (active && !error) setInbox({
          scope,
          items: (data ?? []).map((row) => {
            const view = row.kind === 'evaluation_submitted' ? 'roles' : 'agenda'
            return {
              id: `agenda-${row.id}`,
              agendaId: row.id,
              type: row.kind,
              message: row.message,
              link: invited ? invitedMeetingPath(row.meeting_id, view) : `/${view}?meeting=${row.meeting_id}`,
              time: row.created_at,
              read: row.read,
            }
          }),
        })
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
  }, [clubId, enabled, invited, invitationScope, refreshLocal, scope])

  async function markNotificationsRead() {
    setReadError('')
    if (withLocal) {
      markAllRead()
      refreshLocal()
    }
    const unread = agenda.filter((item) => !item.read).map((item) => item.agendaId)
    if (unread.length) {
      const { error } = await supabase.from('agenda_notifications').update({ read: true }).in('id', unread)
      if (error) {
        setReadError('Could not mark notifications as read. Try again.')
        return
      }
      setInbox((current) => current?.scope === scope ? {
        scope,
        items: current.items.map((item) => unread.includes(item.agendaId) ? { ...item, read: true } : item),
      } : current)
    }
    window.dispatchEvent(new Event(changedEvent))
  }

  return {
    notifications: enabled ? [...agenda, ...(withLocal ? local : [])].sort((a, b) => Date.parse(b.time) - Date.parse(a.time)) : [],
    markNotificationsRead,
    refreshLocal,
    readError,
  }
}
