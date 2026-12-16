import LoadingSkeleton from './LoadingSkeleton.jsx'
import { useEffect, useId, useState } from 'react'
import { getAccount } from '../lib/mockAuth.js'
import { PATH_GROUPS, getPathways } from '../lib/pathwaysStore.js'
import { getMeetingSpeeches, saveMeetingSpeech, saveGuestMeetingSpeech } from '../lib/meetingSpeeches.js'

export default function MeetingSpeechDetails({ meeting, roleId, invitedView = false }) {
  const projectHintId = useId()
  const speaker = /^speaker-\d+$/.test(roleId)
  const evaluator = /^evaluator-\d+$/.test(roleId)
  const [paths, setPaths] = useState([])
  const [details, setDetails] = useState(null)
  const [form, setForm] = useState({ enrollmentId: '', level: 1, projectNumber: 1 })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  useEffect(() => {
    if ((!speaker && !evaluator) || meeting.cancelled) return
    let active = true
    const account = getAccount()
    Promise.all([getMeetingSpeeches(meeting.id), speaker ? invitedView ? Promise.resolve(Object.values(PATH_GROUPS).flat().map((name)=>({id:name,path_name:name,current_level:1}))) : getPathways(account.clubId, null, account.email) : Promise.resolve([])])
      .then(([speeches, enrollments]) => {
        if (!active) return
        const detail = speeches.find((entry) => entry.role_id === roleId.replace('evaluator-', 'speaker-')) ?? null
        setDetails(detail); setPaths(enrollments)
        setForm({ enrollmentId: (invitedView ? detail?.path_name : detail?.enrollment_id) ?? enrollments[0]?.id ?? '', level: detail?.level ?? enrollments[0]?.current_level ?? 1, projectNumber: detail?.project_number ?? 1 })
      }).catch((err) => { if (active) setError(err.message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [meeting.id, meeting.cancelled, roleId, speaker, evaluator, invitedView])
  if ((!speaker && !evaluator) || meeting.cancelled) return null
  const paired = meeting.roles[roleId.replace('evaluator-', 'speaker-')]
  async function save(event) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('')
    try { await (invitedView ? saveGuestMeetingSpeech : saveMeetingSpeech)(meeting.id, roleId, form); setMessage('Speech details saved. Your evaluator can now see them.') }
    catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  const input = 'mt-1 block w-full rounded-lg border border-accent/30 bg-cream px-3 py-2 text-sm'
  return <section className="mt-4 border-t border-accent/20 pt-4" aria-label={speaker ? 'My speech details' : 'Speech to evaluate'}>
    <h3 className="font-semibold text-ink">{speaker ? 'My speech details' : 'Speech to evaluate'}</h3>
    {loading ? <LoadingSkeleton compact spacing="mt-3" label="Loading speech details">
      {speaker ? <div className="grid gap-3 sm:grid-cols-3">{[0, 1, 2].map((field) => <div key={field} className="space-y-1"><div className="skeleton-shimmer h-5 w-24 rounded" /><div className="skeleton-shimmer h-9 rounded-lg" /></div>)}</div> : <div className="skeleton-shimmer h-12 rounded-lg" />}
    </LoadingSkeleton> : speaker ? paths.length ? <form onSubmit={save}>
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
    </form> : <p className="mt-2 text-sm text-ink/60">Ask the VPE to add your selected pathway before choosing a project.</p> : <p className="mt-2 text-sm text-ink/70">
      {details ? `${details.speaker_name}: ${details.path_name} · Level ${details.level} · Project ${details.project_number}` : paired?.takenBy ? `${paired.takenBy} has not entered speech details yet.` : 'No speaker has been assigned to this pair yet.'}
    </p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    {message && <p role="status" className="mt-3 text-sm text-primary">{message}</p>}
  </section>
}
