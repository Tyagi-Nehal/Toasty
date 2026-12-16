import LoadingSkeleton from './LoadingSkeleton.jsx'
import { useEffect, useId, useState } from 'react'
import { getMeetingRoleBriefing } from '../lib/meetingIntroductions.js'
import { getAccount } from '../lib/mockAuth.js'
import { PATH_GROUPS, getPathways } from '../lib/pathwaysStore.js'
import { getMeetingSpeeches, saveMeetingSpeech, saveGuestMeetingSpeech } from '../lib/meetingSpeeches.js'

function EvaluationSpeechDetails({ meeting, roleId }) {
  const speakerRoleId = roleId.replace('evaluator-', 'speaker-')
  const [details, setDetails] = useState(undefined)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const briefing = await getMeetingRoleBriefing(meeting.id)
        if (!active) return
        setDetails(briefing.find((row) => row.role_id === speakerRoleId) ?? null)
        setError('')
      } catch (failure) {
        if (active) setError(failure.message || 'Could not load the assigned speech.')
      }
    }

    load()
    window.addEventListener('focus', load)
    window.addEventListener('toasty-speech-details-saved', load)
    return () => {
      active = false
      window.removeEventListener('focus', load)
      window.removeEventListener('toasty-speech-details-saved', load)
    }
  }, [meeting.id, speakerRoleId])

  const speakerName = details?.name || meeting.roles[speakerRoleId]?.takenBy

  return (
    <section className="mt-4 border-t border-accent/20 pt-4" aria-label="Speech to evaluate">
      <h3 className="font-semibold text-ink">Speech to evaluate</h3>
      {error ? <p role="alert" className="mt-2 text-sm text-red-700">{error}</p> : details === undefined ? (
        <LoadingSkeleton compact spacing="mt-2" label="Loading the assigned speech">
          <div className="space-y-1">
            <div className="skeleton-shimmer h-5 w-28 rounded" />
            <div className="skeleton-shimmer h-5 w-44 rounded" />
            <div className="skeleton-shimmer h-5 w-60 max-w-full rounded" />
          </div>
        </LoadingSkeleton>
      ) : speakerName ? (
        <div className="mt-2 space-y-1 text-sm text-ink/70">
          <p className="font-medium text-ink">{speakerName}</p>
          <p>Speech title: {details?.speech_title || 'Not added yet'}</p>
          <p>{details?.path_name
            ? `${details.path_name} · Level ${details.level} · Project ${details.project_number}`
            : 'The speaker hasn’t entered their pathway and project details yet.'}</p>
        </div>
      ) : <p className="mt-2 text-sm text-ink/70">No speaker has been assigned to this pair yet.</p>}
    </section>
  )
}

export default function MeetingSpeechDetails({ meeting, roleId, invitedView = false }) {
  if (meeting.cancelled) return null
  if (/^evaluator-[1-9]\d*$/.test(roleId)) {
    return <EvaluationSpeechDetails key={`${meeting.id}-${roleId}`} meeting={meeting} roleId={roleId} />
  }
  if (/^speaker-[1-9]\d*$/.test(roleId)) {
    return <SpeakerSpeechDetails meeting={meeting} roleId={roleId} invitedView={invitedView} />
  }
  return null
}

function SpeakerSpeechDetails({ meeting, roleId, invitedView }) {
  const projectHintId = useId()
  const [paths, setPaths] = useState([])
  const [form, setForm] = useState({ enrollmentId: '', level: 1, projectNumber: 1 })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  useEffect(() => {
    let active = true
    const account = getAccount()
    const pathways = invitedView
      ? Promise.resolve(Object.values(PATH_GROUPS).flat().map((name) => ({ id: name, path_name: name, current_level: 1 })))
      : getPathways(account.clubId, null, account.email)
    Promise.all([getMeetingSpeeches(meeting.id), pathways])
      .then(([speeches, enrollments]) => {
        if (!active) return
        const detail = speeches.find((entry) => entry.role_id === roleId) ?? null
        setPaths(enrollments)
        setForm({ enrollmentId: (invitedView ? detail?.path_name : detail?.enrollment_id) ?? enrollments[0]?.id ?? '', level: detail?.level ?? enrollments[0]?.current_level ?? 1, projectNumber: detail?.project_number ?? 1 })
      }).catch((err) => { if (active) setError(err.message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [meeting.id, roleId, invitedView])
  async function save(event) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('')
    try {
      await (invitedView ? saveGuestMeetingSpeech : saveMeetingSpeech)(meeting.id, roleId, form)
      window.dispatchEvent(new Event('toasty-speech-details-saved'))
      setMessage('Speech details saved. Your evaluator can now see them.')
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }
  const input = 'mt-1 block w-full rounded-lg border border-accent/30 bg-cream px-3 py-2 text-sm'
  return <section className="mt-4 border-t border-accent/20 pt-4" aria-label="My speech details">
    <h3 className="font-semibold text-ink">My speech details</h3>
    {loading ? <LoadingSkeleton compact spacing="mt-3" label="Loading speech details">
      <div className="grid gap-3 sm:grid-cols-3">{[0, 1, 2].map((field) => <div key={field} className="space-y-1"><div className="skeleton-shimmer h-5 w-24 rounded" /><div className="skeleton-shimmer h-9 rounded-lg" /></div>)}</div>
    </LoadingSkeleton> : paths.length ? <form onSubmit={save}>
      <fieldset disabled={saving} className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="text-sm">Pathway<select required className={input} value={form.enrollmentId} onChange={(event) => setForm({ ...form, enrollmentId: event.target.value })}>
          {paths.map((path) => <option key={path.id} value={path.id}>{path.path_name}</option>)}
        </select></label>
        <label className="text-sm">Level<input type="number" min="1" max="5" step="1" required className={input} value={form.level} onChange={(event) => setForm({ ...form, level: event.target.value })} /></label>
        <div>
          <label className="block text-sm">Project number
            <input type="number" min="1" max="2147483647" step="any" required className={input} aria-describedby={projectHintId} value={form.projectNumber} onChange={(event) => setForm({ ...form, projectNumber: event.target.value })} />
          </label>
          <p id={projectHintId} className="mt-1 text-xs text-ink/70">For a project with multiple parts, enter 4.1 for Project 4 Part 1 or 4.2 for Part 2.</p>
        </div>
      </fieldset>
      <button disabled={saving} className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-cream disabled:opacity-50">{saving ? 'Saving…' : 'Save speech details'}</button>
    </form> : <p className="mt-2 text-sm text-ink/60">Ask the VPE to add your selected pathway before choosing a project.</p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    {message && <p role="status" className="mt-3 text-sm text-primary">{message}</p>}
  </section>
}
