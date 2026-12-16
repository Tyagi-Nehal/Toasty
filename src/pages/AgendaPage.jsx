import SkeletonText from '../components/SkeletonText.jsx'
import { AGENDA_SEGMENTS } from '../lib/agendaDefaults.js'
import { DEFAULT_SPEAKER_COUNT } from '../data/roleCatalog.js'
import { useInvitation } from '../lib/InvitationContext.jsx'
import MeetingDateSelect from '../components/MeetingDateSelect.jsx'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Clock, User, Megaphone, CalendarClock } from 'lucide-react'
import MemberLayout from '../components/MemberLayout.jsx'
import { getAccount } from '../lib/mockAuth.js'
import { useAgendaDetailsUpdates } from '../lib/useAgendaDetailsUpdates.js'
import { getAgenda, mergeAgendaDetails, getAgendaChangeSummary, syncAgendaWithRoleBoard } from '../lib/mockAgendaStore.js'
import { findNextActiveMeeting, getMeetings } from '../lib/mockRolesStore.js'
import { hasMeetingLink, hasVenue, isMeetingLink } from '../lib/agendaDetails.js'

function formatTimestamp(iso) {
  if (!iso) return null
  return new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function InfoField({ label, value, loading }) {
  if (!value) return null
  return (
    <div>
      <p className="text-xs font-medium text-ink/50">{label}</p>
      <p className="text-sm text-ink">{loading ? <SkeletonText>{value}</SkeletonText> : value}</p>
    </div>
  )
}

const speakerSegmentKeys = ['evaluatorIntroduction', 'speechGuidelines', 'speakerIntroduction', 'speechDelivery']
const speakerSegments = AGENDA_SEGMENTS.filter(({ key }) => speakerSegmentKeys.includes(key))
const speakerSectionStart = AGENDA_SEGMENTS.findIndex(({ key }) => key === speakerSegmentKeys[0])

function previewItems(meeting) {
  const speakerCount = meeting
    ? Object.keys(meeting.roles ?? {}).filter((id) => id.startsWith('speaker-')).length
    : DEFAULT_SPEAKER_COUNT
  const segments = [
    ...AGENDA_SEGMENTS.slice(0, speakerSectionStart),
    ...Array.from({ length: speakerCount }, () => speakerSegments).flat(),
    ...AGENDA_SEGMENTS.slice(speakerSectionStart + speakerSegments.length),
  ]

  return segments.map(({ key, label }, index) => {
    const teamLabels = key === 'taglIntroduction' ? ['Timer', 'Ah-Counter', 'Grammarian', 'Listener'] : []
    return {
      id: index,
      startTime: '00:00 PM',
      endTime: '00:00 PM',
      segment: [label.replace(' (per speaker)', ''), ...teamLabels].join('\n'),
      rolePlayer: ['Role player', ...teamLabels].join('\n'),
      name: Array(1 + teamLabels.length).fill('Member name').join('\n'),
    }
  })
}

const previewAgenda = { theme: 'Meeting theme', wordOfDay: 'Word of the day', meaning: 'A short definition of the word of the day, typically given in one sentence.',
  meetingMode: 'Offline', venue: 'Meeting venue', overallStartTime: '00:00 PM', overallEndTime: '00:00 PM' }

function AgendaMeetingPicker() {
  const invitation = useInvitation()
  return invitation && (
    <div className="mx-auto max-w-4xl px-4">
      <MeetingDateSelect meetings={invitation.meetings} value={invitation.meetingId} onChange={invitation.select} />
    </div>
  )
}

export function AgendaPageSkeleton({ meeting, agenda } = {}) {
  const preview = agenda ?? { ...previewAgenda, items: previewItems(meeting) }
  return <AgendaContent agenda={preview} meeting={meeting} loading />
}

function AgendaLine({ value, loading }) {
  if (!loading) return value
  return <span>{(value || '—').split('\n').map((line, index) => (
    <span key={index} className="block">{line ? <SkeletonText>{line}</SkeletonText> : '\u00a0'}</span>
  ))}</span>
}

function AgendaContent({ agenda, meeting, account, loading = false }) {
  const changeSummary = getAgendaChangeSummary(agenda)
  const meetingLabel = meeting?.label ?? (loading ? 'Meeting 00' : '')
  const dateLabel = agenda.dateLabel || (loading ? meeting?.dateLabel || 'Thursday, 00 Month' : '')
  const heading = meetingLabel ? `${meetingLabel} — ${dateLabel}` : dateLabel
  return (
    <>
      <AgendaMeetingPicker />
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10" role={loading ? 'status' : undefined} aria-label={loading ? 'Loading agenda' : undefined}>
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">
          {loading ? <SkeletonText>{heading}</SkeletonText> : heading}
        </h1>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-ink/50">
          <Clock size={13} />
          {loading ? <SkeletonText>Last updated: Thu 00:00 PM</SkeletonText> : `Last updated: ${formatTimestamp(agenda.updatedAt)}`}
        </p>

        {/* Header info block, matching the club's printed agenda */}
        <div className="mt-4 grid gap-4 rounded-2xl border border-accent/30 bg-white p-5 sm:grid-cols-2">
          <InfoField loading={loading} label="Theme" value={agenda.theme} />
          <InfoField loading={loading} label="Word Of The Day" value={agenda.wordOfDay} />
          {agenda.meaning && (
            <div className="sm:col-span-2">
              <InfoField loading={loading} label="Meaning" value={agenda.meaning} />
            </div>
          )}
          {agenda.others && (
            <div className="sm:col-span-2">
              <InfoField loading={loading} label="Others" value={agenda.others} />
            </div>
          )}
          <InfoField loading={loading} label="Mode" value={agenda.meetingMode} />
          {hasVenue(agenda.meetingMode) && <InfoField loading={loading}
            label="Venue"
            value={agenda.venue ? `${agenda.venue}` : ''}
          />}
          {hasMeetingLink(agenda.meetingMode) && isMeetingLink(agenda.meetingLink) && (
            <div>
              <p className="text-xs font-medium text-ink/50">Link</p>
              {loading ? <span className="text-sm"><SkeletonText className="w-40" /></span>
                : <a href={agenda.meetingLink} target="_blank" rel="noopener noreferrer" className="block break-all text-sm text-primary underline">{agenda.meetingLink}</a>}
            </div>
          )}
          <InfoField loading={loading}
            label="Time"
            value={
              agenda.overallStartTime && agenda.overallEndTime
                ? `${agenda.overallStartTime} to ${agenda.overallEndTime}`
                : ''
            }
          />
        </div>

        {changeSummary && (
          <div className="mt-4 flex items-start gap-3 rounded-2xl bg-accent/15 p-4 text-sm text-ink/70">
            <Megaphone size={18} className="mt-0.5 shrink-0 text-primary" />
            <p>
              <span className="font-semibold text-ink">Agenda Updated</span> —{' '}
              {loading ? <SkeletonText>{changeSummary}</SkeletonText> : changeSummary}
            </p>
          </div>
        )}

        {/* Desktop table */}
        <div className="mt-6 hidden overflow-hidden rounded-2xl border border-accent/30 bg-white sm:block">
          <div className="overflow-x-auto">
            <table className="w-full table-fixed text-left text-sm">
              <colgroup>
                <col className="w-[14%]" />
                <col className="w-[14%]" />
                <col className="w-[25%]" />
                <col className="w-[22%]" />
                <col className="w-[25%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-accent/20 bg-cream/60 text-xs uppercase tracking-wide text-ink/50">
                  <th className="px-4 py-3 font-semibold">Start Time</th>
                  <th className="px-4 py-3 font-semibold">End Time</th>
                  <th className="px-4 py-3 font-semibold">Segment</th>
                  <th className="px-4 py-3 font-semibold">Role Player</th>
                  <th className="px-4 py-3 font-semibold">Name</th>
                </tr>
              </thead>
              <tbody>
                {agenda.items.map((item) => {
                  const isMine = !loading && item.name && account?.name && item.name.includes(account.name)
                  return (
                    <tr
                      key={item.id}
                      className={`border-b border-accent/10 last:border-0 ${
                        isMine ? 'bg-primary/5' : ''
                      }`}
                    >
                      <td className="px-4 py-3 text-ink/60"><AgendaLine value={item.startTime} loading={loading} /></td>
                      <td className="px-4 py-3 text-ink/60"><AgendaLine value={item.endTime} loading={loading} /></td>
                      <td className="whitespace-pre-line break-words px-4 py-3 font-medium text-ink">
                        <AgendaLine value={item.segment} loading={loading} />
                      </td>
                      <td className="whitespace-pre-wrap break-words px-4 py-3 text-ink/70"><AgendaLine value={item.rolePlayer} loading={loading} /></td>
                      <td className="whitespace-pre-wrap break-words px-4 py-3">
                        <span className="text-ink/70"><AgendaLine value={item.name || '—'} loading={loading} /></span>
                        {isMine && (
                          <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                            You
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Mobile cards */}
        <div className="mt-6 space-y-3 sm:hidden">
          {agenda.items.map((item) => {
            const isMine = !loading && item.name && account?.name && item.name.includes(account.name)
            return (
              <div
                key={item.id}
                className={`rounded-2xl border p-4 ${
                  isMine ? 'border-primary/40 bg-primary/5' : 'border-accent/25 bg-white'
                }`}
              >
                <p className="flex items-center gap-1.5 text-xs text-ink/50">
                  <Clock size={12} />
                  <AgendaLine value={`${item.startTime} – ${item.endTime}`} loading={loading} />
                </p>
                <p className="mt-1 whitespace-pre-line font-semibold text-ink"><AgendaLine value={item.segment} loading={loading} /></p>
                <p className="mt-0.5 whitespace-pre-line text-xs text-ink/50">
                  <AgendaLine value={item.rolePlayer} loading={loading} />
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 whitespace-pre-line text-sm text-ink/70">
                  <User size={13} className="shrink-0" />
                  <AgendaLine value={item.name || '—'} loading={loading} />
                  {isMine && (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                      You
                    </span>
                  )}
                </p>
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}

export default function AgendaPage() {
  const invitation=useInvitation()
  const invitedMeetings=invitation?.meetings
  const [meeting, setMeeting] = useState(null)
  const [agenda, setAgenda] = useState(null)
  const [loadingAgenda, setLoadingAgenda] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [searchParams] = useSearchParams()
  const requestedMeetingId = Number(searchParams.get('meeting')) || invitation?.meetingId || null

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadingAgenda(null)
    setError('')
    ;(invitedMeetings ? Promise.resolve(invitedMeetings) : getMeetings()).then(async (meetings) => {
      if (cancelled) return
      // Nearest active (not cancelled) upcoming meeting first; fall back
      // to the most recent one.
      const upcoming = findNextActiveMeeting(meetings)
      const target = meetings.find((candidate) => candidate.id === requestedMeetingId) ?? upcoming ?? meetings[meetings.length - 1]
      setMeeting(target ?? null)
      if (target) {
        const loaded = await getAgenda(target.id)
        if (cancelled) return
        setLoadingAgenda(loaded)
        // Pull in any Role Management / self-select changes that
        // happened since this agenda was last opened.
        const synced = loaded ? await syncAgendaWithRoleBoard(target.id, loaded, {meeting:target,readOnly:Boolean(invitedMeetings)}) : null
        if (!cancelled) setAgenda(synced)
      } else {
        setAgenda(null)
      }
    }).catch((err) => { if (!cancelled) setError(err.message || 'Could not load the agenda.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [requestedMeetingId, invitedMeetings])

  useAgendaDetailsUpdates(loading ? null : meeting?.id, (latest) => {
    if (latest.meetingId === meeting?.id) setAgenda((current) => mergeAgendaDetails(current, latest))
  })

  if (loading) {
    return <MemberLayout><AgendaPageSkeleton meeting={meeting} agenda={loadingAgenda} /></MemberLayout>
  }

  if (error || !agenda) {
    return (
      <MemberLayout>
        <AgendaMeetingPicker />
        <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
          <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Agenda</h1>
          <div className="mt-6 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-accent/40 bg-white p-10 text-center">
            <CalendarClock size={28} className="text-ink/30" />
            <p role={error ? 'alert' : undefined} className="text-sm text-ink/50">
              {error || `The agenda for ${meeting?.label || 'this meeting'} hasn't been published yet.`}
            </p>
          </div>
        </div>
      </MemberLayout>
    )
  }

  return <MemberLayout><AgendaContent agenda={agenda} meeting={meeting} account={getAccount()} /></MemberLayout>
}
