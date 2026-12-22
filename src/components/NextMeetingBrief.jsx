import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, BookOpen, CalendarDays } from 'lucide-react'
import { getAgenda } from '../lib/mockAgendaStore.js'
import { getMeetingRoleEntries } from '../lib/mockRolesStore.js'

export default function NextMeetingBrief({ meeting, loading, error, invitation }) {
  const meetingId = meeting?.id
  const [details, setDetails] = useState({ meetingId: null, agenda: null, loading: true, error: false })

  useEffect(() => {
    if (!meetingId) return
    let cancelled = false
    let request = 0
    async function refresh() {
      const currentRequest = ++request
      try {
        const agenda = await getAgenda(meetingId)
        if (!cancelled && currentRequest === request) setDetails({ meetingId, agenda, loading: false, error: false })
      } catch {
        if (!cancelled && currentRequest === request) setDetails({ meetingId, agenda: null, loading: false, error: true })
      }
    }
    refresh()
    window.addEventListener('focus', refresh)
    const timer = window.setInterval(() => { if (!document.hidden) refresh() }, 30000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [meetingId])

  const current = details.meetingId === meetingId ? details : { loading: true }
  const agenda = current.agenda
  const roles = meeting ? getMeetingRoleEntries(meeting.roles).filter((role) => meeting.myRoleIds?.includes(role.id)) : []

  return (
    <section aria-labelledby="next-meeting-heading" className="min-w-0 self-start rounded-3xl border border-accent/30 bg-white p-6">
      <h2 id="next-meeting-heading" className="flex items-center gap-2 text-base font-bold text-ink">
        <CalendarDays size={18} className="text-primary" aria-hidden="true" />
        {invitation ? 'Your meeting brief' : 'My next meeting'}
      </h2>
      {loading ? <p role="status" className="mt-4 text-sm text-ink/50">Loading your meeting…</p>
        : error ? <p className="mt-4 text-sm text-ink/60">Your meeting details are unavailable. Use “Try again” in Upcoming Meetings.</p>
          : !meeting ? <p className="mt-4 text-sm text-ink/60">Your next meeting brief will appear once a meeting is scheduled.</p>
            : <>
              <p className="mt-2 text-sm font-medium text-ink">{meeting.label}</p>
              <p className="mt-1 text-xs text-ink/50">{meeting.dateLabel}{meeting.time ? ` · ${meeting.time}` : ''}</p>
              <div className="mt-5 rounded-2xl bg-cream p-4">
                <p className="text-xs font-semibold text-primary">{roles.length > 1 ? 'Your roles' : 'Your role'}</p>
                <p className="mt-1 break-words text-sm font-semibold text-ink">{roles.map((role) => role.name).join(', ') || 'No role assigned yet'}</p>
              </div>
              {current.loading ? <p role="status" className="mt-5 text-sm text-ink/50">Loading meeting theme and word…</p>
                : current.error ? <p role="alert" className="mt-5 text-sm text-ink/60">Could not load the theme and word. Open the agenda to try again.</p>
                  : <dl className="mt-5 space-y-5">
                    <div>
                      <dt className="text-xs font-semibold text-ink/50">Meeting theme</dt>
                      <dd className="mt-1 whitespace-pre-line break-words text-sm font-semibold text-ink">{agenda?.theme?.trim() || 'To be announced'}</dd>
                    </div>
                    <div className="border-t border-accent/20 pt-5">
                      <dt className="flex items-center gap-2 text-xs font-semibold text-ink/50"><BookOpen size={15} aria-hidden="true" />Word of the Day</dt>
                      <dd className="mt-2 whitespace-pre-line break-words text-lg font-bold text-primary">{agenda?.wordOfDay?.trim() || 'To be announced'}</dd>
                      {agenda?.wordOfDay?.trim() && <dd className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-ink/60">{agenda.meaning?.trim() || 'Meaning to be added.'}</dd>}
                    </div>
                  </dl>}
              <Link to={invitation ? invitation.path(meeting.id, 'agenda') : `/agenda?meeting=${meeting.id}`} className="mt-6 inline-flex items-center gap-2 rounded text-sm font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
                Open this meeting’s agenda <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </>}
    </section>
  )
}
