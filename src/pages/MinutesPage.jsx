import SkeletonText from '../components/SkeletonText.jsx'
import { useInvitation } from '../lib/InvitationContext.jsx'
import MeetingDateSelect from '../components/MeetingDateSelect.jsx'
import { defaultAgendaMeeting } from '../lib/agendaDetails.js'
import { useEffect, useState } from 'react'
import {
  FileText,
  MapPin,
  Mic,
  MessageSquare,
  ListChecks,
  Award,
  Clock,
  Hourglass,
} from 'lucide-react'
import MemberLayout from '../components/MemberLayout.jsx'
import { getAllSubmittedMOMs } from '../lib/mockMOMStore.js'
import { getMeetings } from '../lib/mockRolesStore.js'

function Section({ icon: Icon, title, children }) {
  return (
    <div className="mt-6 rounded-3xl border border-accent/30 bg-white p-5 sm:p-6">
      <div className="flex items-center gap-2 font-semibold text-ink">
        <Icon size={17} className="text-primary" />
        {title}
      </div>
      <div className="mt-4 space-y-3">{children}</div>
    </div>
  )
}

function Field({ label, value, loading }) {
  return (
    <div>
      <p className="text-xs font-medium text-ink/50">{label}</p>
      <p className="mt-0.5 text-sm text-ink">{loading ? <SkeletonText className="w-32" /> : value || '—'}</p>
    </div>
  )
}

// Singular roles are now { name, comments } pairs — small shared renderer
// so we don't repeat the same two-Field block nine times.
function RoleField({ label, value, loading }) {
  return (
    <>
      <Field loading={loading} label={label} value={value?.name} />
      <Field loading={loading} label={`${label} — Comments`} value={value?.comments} />
    </>
  )
}

const previewMinutes = {
  speakers: [{}],
  evaluators: [{}],
  ttSpeakers: [{}],
}

export function MinutesPageSkeleton() {
  const invitation = useInvitation()
  const meeting = invitation?.meetings.find((candidate) => candidate.id === invitation.meetingId)
  return <MinutesContent meeting={meeting} mom={previewMinutes} meetings={invitation?.meetings ?? []} loading />
}

function MinutesContent({ mom, meeting, meetings, onChange, loading = false }) {
  // Defensive: content is a jsonb blob saved as-is by the Secretary's
  // form (mockMOMStore.js), not schema-validated -- an incomplete or
  // stale row (e.g. content reset to {} without deleting the row) must
  // never crash this page to a blank screen, just render as "nothing
  // recorded" for whatever's missing.
  const speakers = mom.speakers ?? []
  const evaluators = mom.evaluators ?? []
  const ttSpeakers = mom.ttSpeakers ?? []
  const submittedLabel = mom.submittedAt
    ? new Date(mom.submittedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : null

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10" role={loading ? 'status' : undefined} aria-label={loading ? 'Loading minutes' : undefined}>
      <div className="flex items-center gap-2 text-sm font-semibold text-primary">
        <FileText size={16} />
        Minutes of Meeting
      </div>
      <h1 className="mt-1 text-2xl font-extrabold text-ink sm:text-3xl">{loading ? <SkeletonText>{meeting?.dateLabel || 'Thursday, 00 Month'}</SkeletonText> : meeting.dateLabel}</h1>
      {mom.theme && <p className="text-sm text-ink/60">{loading ? <SkeletonText>Theme: Meeting theme</SkeletonText> : `Theme: ${mom.theme}`}</p>}
      {(submittedLabel || loading) && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-ink/50">
          <Clock size={13} />
          {loading ? <SkeletonText>Published 00 Month 0000, 00:00</SkeletonText> : `Published ${submittedLabel}`}
        </p>
      )}

      <MeetingDateSelect meetings={meetings} value={meeting?.id} onChange={onChange} loading={loading} />

      <Section icon={MapPin} title="Meeting Details">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field loading={loading} label="Location" value={mom.location} />
          <Field loading={loading} label="Meeting time" value={`${mom.startTime} – ${mom.endTime}`} />
        </div>
      </Section>

      <Section icon={MessageSquare} title="Sergeant at Arms">
        <div className="grid gap-4 sm:grid-cols-2">
          <RoleField loading={loading} label="Sergeant at Arms" value={mom.saa} />
        </div>
      </Section>

      <Section icon={MessageSquare} title="Presiding Officer">
        <div className="grid gap-4 sm:grid-cols-2">
          <RoleField loading={loading} label="Presiding Officer" value={mom.presidingOfficer} />
        </div>
      </Section>

      <Section icon={MessageSquare} title="Toastmaster of the Day">
        <div className="grid gap-4 sm:grid-cols-2">
          <RoleField loading={loading} label="Toastmaster of the Day" value={mom.tmod} />
        </div>
      </Section>

      <Section icon={Mic} title="Speakers">
        {speakers.length === 0 && <p className="text-sm text-ink/50">No speakers recorded.</p>}
        {speakers.map((speaker, i) => (
          <div key={speaker.key ?? i} className="rounded-2xl bg-cream/60 p-4">
            <p className="text-sm font-semibold text-ink">{loading ? <SkeletonText className="w-28" /> : speaker.name || '—'}</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <Field loading={loading} label="Project" value={speaker.project} />
              <Field loading={loading} label="Comments" value={speaker.comments} />
            </div>
          </div>
        ))}
      </Section>

      <Section icon={MessageSquare} title="Evaluators">
        {evaluators.length === 0 && (
          <p className="text-sm text-ink/50">No evaluators recorded.</p>
        )}
        {evaluators.map((evaluator, i) => (
          <div key={evaluator.key ?? i} className="rounded-2xl bg-cream/60 p-4">
            <p className="text-sm font-semibold text-ink">
              {loading ? <SkeletonText className="w-36" /> : evaluator.name || '—'}{' '}
              {evaluator.speakerEvaluated && (
                <span className="font-normal text-ink/50">
                  evaluated {evaluator.speakerEvaluated}
                </span>
              )}
            </p>
            <div className="mt-2">
              <Field loading={loading} label="Comments" value={evaluator.comments} />
            </div>
          </div>
        ))}
      </Section>

      <Section icon={MessageSquare} title="Table Topics">
        <div className="grid gap-4 sm:grid-cols-2">
          <RoleField loading={loading} label="TT Master" value={mom.ttMaster} />
        </div>
        {ttSpeakers.length === 0 ? (
          <p className="text-sm text-ink/50">No table topic speakers recorded.</p>
        ) : (
          ttSpeakers.map((speaker, i) => (
            <div key={speaker.key ?? i} className="rounded-2xl bg-cream/60 p-4">
              <p className="text-sm font-semibold text-ink">{loading ? <SkeletonText className="w-28" /> : speaker.name || '—'}</p>
              <div className="mt-2">
                <Field loading={loading} label="Comments" value={speaker.comments} />
              </div>
            </div>
          ))
        )}
      </Section>

      <Section icon={ListChecks} title="Timer">
        <div className="grid gap-4 sm:grid-cols-2">
          <RoleField loading={loading} label="Timer" value={mom.timer} />
        </div>
      </Section>

      <Section icon={ListChecks} title="Ah-Counter">
        <div className="grid gap-4 sm:grid-cols-2">
          <RoleField loading={loading} label="Ah-Counter" value={mom.ahCounter} />
        </div>
      </Section>

      <Section icon={ListChecks} title="Grammarian">
        <div className="grid gap-4 sm:grid-cols-2">
          <RoleField loading={loading} label="Grammarian" value={mom.grammarian} />
        </div>
      </Section>

      <Section icon={ListChecks} title="Listener">
        <div className="grid gap-4 sm:grid-cols-2">
          <RoleField loading={loading} label="Listener" value={mom.listener} />
        </div>
      </Section>

      <Section icon={MessageSquare} title="General Evaluator">
        <div className="grid gap-4 sm:grid-cols-2">
          <RoleField loading={loading} label="General Evaluator" value={mom.ge} />
        </div>
        <Field loading={loading} label="Overall Meeting Evaluation" value={mom.geOverallComments} />
      </Section>

      <Section icon={Award} title="Awards Given">
        <p className="text-sm text-ink/80">{loading ? <SkeletonText className="w-36" /> : mom.awardsGiven || '—'}</p>
      </Section>

      <Section icon={ListChecks} title="Action Items">
        <p className="text-sm text-ink/80">{loading ? <SkeletonText className="w-36" /> : mom.actionItems || '—'}</p>
      </Section>
    </div>
  )
}

export default function MinutesPage() {
  const invitation=useInvitation()
  const invitedMeetings=invitation?.meetings
  const invitedId=invitation?.meetingId
  const [published, setPublished] = useState([])
  const [activeMeetingId, setActiveMeetingId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError(false)
    ;(invitedMeetings ? Promise.resolve(invitedMeetings) : getMeetings({ includeAgendaTiming: true })).then(async (meetings) => {
      const submittedByMeetingId = await getAllSubmittedMOMs(invitedMeetings?.map((meeting)=>meeting.id))
      if (!active) return
      const withMom = meetings
        .filter((m) => invitedMeetings || !m.cancelled && submittedByMeetingId[m.id])
        .map((m) => ({ meeting: m, mom: submittedByMeetingId[m.id] }))
        .sort((a, b) => (a.meeting.date || "").localeCompare(b.meeting.date || ""))
      setPublished(withMom)
      setActiveMeetingId((prev) => prev ?? invitedId ?? defaultAgendaMeeting(withMom.map(({ meeting }) => meeting))?.id ?? null)
    }).catch(() => { if (active) setLoadError(true) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [invitedMeetings, invitedId])

  if (loading) {
    return (
      <MemberLayout>
        <MinutesPageSkeleton />
      </MemberLayout>
    )
  }

  if (loadError) {
    return <MemberLayout><p role="alert" className="mx-auto max-w-3xl px-4 py-10 text-sm text-red-700">Could not load the minutes. Reload the page to try again.</p></MemberLayout>
  }

  const active = published.find((p) => p.meeting.id === activeMeetingId)

  if (!active?.mom) {
    return (
      <MemberLayout>
        <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-20 text-center sm:px-6">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/20 text-primary">
            <Hourglass size={26} />
          </div>
          <h1 className="text-xl font-bold text-ink">Minutes not published yet</h1>
          {invitation && <MeetingDateSelect meetings={invitation.meetings} value={invitedId} onChange={invitation.select} />}
          <p className="text-sm text-ink/60">
            The Secretary hasn't submitted the minutes for this meeting yet.
            Check back after the meeting.
          </p>
        </div>
      </MemberLayout>
    )
  }

  return (
    <MemberLayout>
      <MinutesContent mom={active.mom} meeting={active.meeting} meetings={published.map(({ meeting }) => meeting)}
        onChange={invitation ? invitation.select : setActiveMeetingId} />
    </MemberLayout>
  )
}
