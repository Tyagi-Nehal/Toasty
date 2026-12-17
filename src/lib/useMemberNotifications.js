import { useCallback, useEffect, useState } from 'react'
import { getNotifications, markLocalNotificationsRead } from './mockNotificationsStore.js'
import { getRealNotificationsFor } from './mockRolesStore.js'
import { invitedMeetingPath } from './invitationNavigation.js'
import { supabase } from './supabaseClient.js'

const readEvent = 'toasty:notifications-read'

export function useMemberNotifications({ clubId, email, enabled, invitedMeetingIds = null }) {
  const invited = invitedMeetingIds !== null
  const invitationScope = invitedMeetingIds?.join(',') ?? ''
  const scope = invited ? `invited:${email}:${invitationScope}` : `club:${email}:${clubId}`
  const withLocal = enabled && !invited
  const [local, setLocal] = useState(() => withLocal ? getNotifications() : [])
  const [inbox, setInbox] = useState(null)
  const [readError, setReadError] = useState('')
  const remote = inbox?.scope === scope ? inbox.items : []
  const refreshLocal = useCallback(() => setLocal(withLocal ? getNotifications() : []), [withLocal])

  useEffect(() => {
    if (!enabled || (invited ? !invitationScope : !clubId)) return
    let active = true
    let readDuringRefresh = null

    function applyRead({ detail: ids }) {
      ids.forEach((id) => readDuringRefresh?.add(id))
      setInbox((current) => current?.scope === scope ? {
        scope,
        items: current.items.map((item) => ids.includes(item.id) ? { ...item, read: true } : item),
      } : current)
      refreshLocal()
    }

    async function refresh() {
      if (readDuringRefresh || document.hidden) return
      readDuringRefresh = new Set()
      refreshLocal()
      try {
        let query = supabase.from('agenda_notifications')
          .select('id,meeting_id,kind,message,created_at,read')
        if (invited) query = query.in('meeting_id', invitationScope.split(',')).not('guest_invitation_id', 'is', null)
        else query = query.eq('club_id', clubId)

        const [agenda, roles] = await Promise.all([
          query.order('id', { ascending: false }).limit(30),
          invited ? { data: [], error: null } : getRealNotificationsFor(email, clubId),
        ])
        if (!active) return
        const confirmedRead = readDuringRefresh
        const agendaItems = (agenda.data ?? []).map((row) => {
          const view = row.kind === 'evaluation_submitted' ? 'roles' : 'agenda'
          return {
            id: `agenda-${row.id}`,
            remoteId: row.id,
            table: 'agenda_notifications',
            type: row.kind,
            message: row.message,
            link: invited ? invitedMeetingPath(row.meeting_id, view) : `/${view}?meeting=${row.meeting_id}`,
            time: row.created_at,
            read: row.read,
          }
        })
        const roleItems = (roles.data ?? []).map((row) => ({
          id: `role-${row.id}`,
          remoteId: row.id,
          table: 'role_notifications',
          type: 'role_backed_out',
          message: row.message,
          link: row.meeting_id ? `/role-management?meeting=${row.meeting_id}` : '/role-management',
          time: row.created_at,
          read: row.read,
        }))
        setInbox((current) => {
          const previous = current?.scope === scope ? current.items : []
          const items = [
            ...(agenda.error ? previous.filter((item) => item.table === 'agenda_notifications') : agendaItems),
            ...(roles.error ? previous.filter((item) => item.table === 'role_notifications') : roleItems),
          ]
          return { scope, items: items.map((item) => confirmedRead.has(item.id) ? { ...item, read: true } : item) }
        })
      } finally {
        readDuringRefresh = null
      }
    }
    refresh()
    const timer = window.setInterval(refresh, 10000)
    window.addEventListener(readEvent, applyRead)
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener(readEvent, applyRead)
      window.removeEventListener('focus', refresh)
    }
  }, [clubId, email, enabled, invited, invitationScope, refreshLocal, scope])

  const items = [...remote, ...(withLocal ? local : [])]
  async function markNotificationsRead() {
    await markRead(items.filter((item) => !item.read))
  }

  function markNotificationRead(notice) {
    if (!notice.read) return markRead([notice])
  }

  async function markRead(unread) {
    setReadError('')
    const publishRead = (ids) => window.dispatchEvent(new CustomEvent(readEvent, { detail: ids }))
    const localIds = unread.filter((item) => !item.table).map((item) => item.id)
    if (localIds.length) {
      markLocalNotificationsRead(localIds)
      refreshLocal()
      publishRead(localIds)
    }

    const writes = ['agenda_notifications', 'role_notifications'].map(async (table) => {
      const notices = unread.filter((item) => item.table === table)
      if (!notices.length) return true
      const { data, error } = await supabase.from(table).update({ read: true })
        .in('id', notices.map((item) => item.remoteId)).select('id')
      if (error) return false
      const updated = new Set(data.map((row) => row.id))
      publishRead(notices.filter((item) => updated.has(item.remoteId)).map((item) => item.id))
      return updated.size === notices.length
    })
    if (!(await Promise.all(writes)).every(Boolean)) setReadError('Could not mark notifications as read. Try again.')
  }

  return {
    notifications: enabled ? items.sort((a, b) => Date.parse(b.time) - Date.parse(a.time)) : [],
    markNotificationRead,
    markNotificationsRead,
    refreshLocal,
    readError,
  }
}
