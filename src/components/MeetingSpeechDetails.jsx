import SaveButton from './SaveButton.jsx'
import SkeletonText from './SkeletonText.jsx'
import LoadingSkeleton from './LoadingSkeleton.jsx'
import { useEffect, useId, useState } from 'react'
import { getMeetingRoleBriefing } from '../lib/meetingIntroductions.js'
import { getAccount } from '../lib/mockAuth.js'
import { PATH_GROUPS, getPathways } from '../lib/pathwaysStore.js'
import { getMeetingSpeeches, saveMeetingSpeech, saveGuestMeetingSpeech } from '../lib/meetingSpeeches.js'

function EvaluationDetailsSkeleton() {
  return <LoadingSkeleton compact spacing="mt-2" label="Loading the assigned speech">
    <div className="space-y-1 text-sm">
      <p><SkeletonText className="w-28" /></p>
      <p><SkeletonText className="w-44" /></p>
      <p><SkeletonText className="w-60" /></p>
    </div>
  </LoadingSkeleton>
}

const projectHint = 'For a project with multiple parts, enter 4.1 for Project 4 Part 1 or 4.2 for Part 2.'
const speechFields = 'mt-3 grid gap-3 sm:grid-cols-3'
const speechInput = 'mt-1 block w-full rounded-lg border border-accent/30 bg-cream px-3 py-2 text-sm'

function SpeakerDetailsSkeleton() {
  return <LoadingSkeleton compact spacing="mt-0" label="Loading speech details">
    <div>
      <div className={speechFields}>
        {['Pathway', 'Level', 'Project number'].map((label) => (
          <div key={label} className="text-sm">
            <SkeletonText>{label}</SkeletonText>
            <div className={`${speechInput} skeleton-shimmer`}>&nbsp;</div>
            {label === 'Project number' && <p className="invisible mt-1 text-xs">{projectHint}</p>}
          </div>
        ))}
      </div>
      <div className="skeleton-shimmer mt-3 inline-block rounded-full px-4 py-2 text-sm font-semibold">
        <span className="invisible">Save speech details</span>
      </div>
    </div>
  </LoadingSkeleton>
}

export function MeetingSpeechDetailsSkeleton({ roleId }) {
  const speaker = roleId.startsWith('speaker-')
  return <div className="mt-4 border-t border-accent/20 pt-4">
    <p className="font-semibold text-ink">{speaker ? 'My speech details' : 'Speech to evaluate'}</p>
    {speaker ? <SpeakerDetailsSkeleton /> : <EvaluationDetailsSkeleton />}
  </div>
}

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
        <EvaluationDetailsSkeleton />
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
  const [savedForm, setSavedForm] = useState(null)
  const maxLevel = invitedView ? 5 : (paths.find((path) => path.id === form.enrollmentId)?.current_level ?? 1)
  const saved = savedForm !== null && form.enrollmentId === savedForm.enrollmentId
    && Number(form.level) === Number(savedForm.level) && Number(form.projectNumber) === Number(savedForm.projectNumber)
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
        const current = { enrollmentId: (invitedView ? detail?.path_name : detail?.enrollment_id) ?? enrollments[0]?.id ?? '', level: detail?.level ?? enrollments[0]?.current_level ?? 1, projectNumber: detail?.project_number ?? 1 }
        setForm(current)
        setSavedForm(detail ? current : null)
      }).catch((err) => { if (active) setError(err.message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [meeting.id, roleId, invitedView])
  async function save(event) {
    event.preventDefault()
    if (saved || saving) return
    if (Number(form.level) > maxLevel) {
      setError(`Choose Level ${maxLevel} or earlier for this pathway.`)
      return
    }
    setSaving(true); setError('')
    try {
      await (invitedView ? saveGuestMeetingSpeech : saveMeetingSpeech)(meeting.id, roleId, form)
      window.dispatchEvent(new Event('toasty-speech-details-saved'))
      setSavedForm(form)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }
  return <section className="mt-4 border-t border-accent/20 pt-4" aria-label="My speech details">
    <h3 className="font-semibold text-ink">My speech details</h3>
    {loading ? <SpeakerDetailsSkeleton /> : paths.length ? <form onSubmit={save}>
      <fieldset disabled={saving} className={speechFields}>
        <label className="text-sm">Pathway<select required className={speechInput} value={form.enrollmentId} onChange={(event) => {
          const enrollmentId = event.target.value
          const limit = invitedView ? 5 : paths.find((path) => path.id === enrollmentId).current_level
          setForm({ ...form, enrollmentId, level: Math.min(Number(form.level) || 1, limit) })
        }}>
          {paths.map((path) => <option key={path.id} value={path.id}>{path.path_name}</option>)}
        </select></label>
        <label className="text-sm">Level<input type="number" min="1" max={maxLevel} step="1" required className={speechInput}
          onInvalid={(event) => {
            if (event.currentTarget.validity.rangeOverflow) setError(`Choose Level ${maxLevel} or earlier for this pathway.`)
          }}
          value={form.level} onChange={(event) => { setForm({ ...form, level: event.target.value }); setError('') }} /></label>
        <div>
          <label className="block text-sm">Project number
            <input type="number" min="1" max="2147483647" step="any" required className={speechInput} aria-describedby={projectHintId} value={form.projectNumber} onChange={(event) => setForm({ ...form, projectNumber: event.target.value })} />
          </label>
          <p id={projectHintId} className="mt-1 text-xs text-ink/70">{projectHint}</p>
        </div>
      </fieldset>
      <SaveButton saving={saving} saved={saved} className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-cream disabled:opacity-50">Save speech details</SaveButton>
    </form> : <p className="mt-2 text-sm text-ink/60">Ask the VPE to add your selected pathway before choosing a project.</p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
  </section>
}
