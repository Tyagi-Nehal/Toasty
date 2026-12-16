import LoadingSkeleton from './LoadingSkeleton.jsx'
import { useEffect, useState } from 'react'
import MeetingModeFields from './MeetingModeFields.jsx'
import { getAgenda, mergeAgendaDetails, saveRoleAgendaDetails } from '../lib/mockAgendaStore.js'
import { hasMeetingLink, isMeetingLink } from '../lib/agendaDetails.js'
import { useAgendaDetailsUpdates } from '../lib/useAgendaDetailsUpdates.js'

const emptyAgenda = { theme: '', wordOfDay: '', meaning: '', meetingMode: 'Offline', meetingLink: '', venue: '' }

export default function RoleAgendaDetails({ meeting, roleId }) {
  const [saved, setSaved] = useState(null)
  const [edits, setEdits] = useState({})
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const supported = ['saa', 'tmod', 'grammarian'].includes(roleId)
  useEffect(() => {
    if (!supported) return
    let cancelled = false
    getAgenda(meeting.id).then((agenda) => {
      if (!cancelled) setSaved(agenda ?? emptyAgenda)
    }).catch(() => { if (!cancelled) setError('Could not load agenda details. Please try again.') })
    return () => { cancelled = true }
  }, [meeting.id, supported])
  useAgendaDetailsUpdates(supported && !meeting.cancelled ? meeting.id : null, (latest) => {
    if (!saving) setSaved((current) => mergeAgendaDetails(current?.meetingId ? current : null, latest))
  })
  if (!supported) return null

  const draft = saved && { ...saved, ...edits }
  const overridden = saved?.vpeOverriddenFields ?? []
  const overrideLabel = (field) => overridden.includes(field) && (
    <span className="ml-2 font-semibold text-primary">Overridden by VPE</span>
  )

  function update(field, value) {
    setEdits((previous) => ({ ...previous, [field]: value }))
    setMessage('')
    setError('')
  }
  async function save(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      // Use current saved values for fields this role holder did not edit.
      const current = await getAgenda(meeting.id)
      const next = { ...emptyAgenda, ...current, ...edits }
      if (roleId === 'saa' && hasMeetingLink(next.meetingMode) && !isMeetingLink(next.meetingLink)) {
        setError('Enter a valid meeting link starting with https:// or http://.')
        return
      }
      await saveRoleAgendaDetails(meeting.id, roleId, next)
      setSaved(await getAgenda(meeting.id) ?? next)
      setEdits({})
      setMessage('Saved to the agenda. The VPE can override these details.')
    } catch (err) {
      setError(err.message || 'Could not save agenda details.')
    } finally {
      setSaving(false)
    }
  }
  const disabled = saving || meeting.cancelled || (meeting.hoursUntilMeeting ?? -1) < 0
  const prefix = `role-${meeting.id}-${roleId}`
  const inputClass = 'mt-1 w-full rounded-lg border border-accent/30 bg-white px-3 py-2 text-sm text-ink disabled:opacity-60'
  return (
    <form onSubmit={save} className="mt-4 border-t border-accent/20 pt-4" aria-label={`${roleId === 'saa' ? 'SAA' : roleId === 'tmod' ? 'TMOD' : 'Grammarian'} agenda details`}>
      <p className="mb-3 text-xs text-ink/60">{roleId === 'saa' ? 'Set the meeting mode and logistics for the agenda.' : 'Add your role’s details to the agenda.'}</p>
      {!draft ? !error && <LoadingSkeleton compact spacing="mt-2" label="Loading agenda details">
        <div className="space-y-2"><div className="skeleton-shimmer h-4 w-24 rounded" /><div className="skeleton-shimmer h-9 rounded-lg" /><div className="skeleton-shimmer h-9 w-28 rounded-full" /></div>
      </LoadingSkeleton> : (
        <>
          {roleId === 'saa' ? <MeetingModeFields prefix={prefix} value={draft} onChange={update} disabled={disabled} overriddenFields={overridden} /> : (
            <div className="space-y-3">
              <label className="block text-xs text-ink/60" htmlFor={`${prefix}-value`}>
                {roleId === 'tmod' ? 'Theme' : 'Word Of The Day'}
                {overrideLabel(roleId === 'tmod' ? 'theme' : 'word_of_day')}
                <input id={`${prefix}-value`} required maxLength={200} disabled={disabled} className={inputClass}
                  value={(roleId === 'tmod' ? draft.theme : draft.wordOfDay) || ''}
                  onChange={(e) => update(roleId === 'tmod' ? 'theme' : 'wordOfDay', e.target.value)} />
              </label>
              {roleId === 'grammarian' && <label className="block text-xs text-ink/60" htmlFor={`${prefix}-meaning`}>
                Meaning{overrideLabel('meaning')}
                <textarea id={`${prefix}-meaning`} required maxLength={2000} value={draft.meaning || ''} disabled={disabled}
                  onChange={(e) => update('meaning', e.target.value)} className={inputClass} />
              </label>}
            </div>
          )}
          <button disabled={disabled} type="submit" className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-cream disabled:opacity-40">
            {saving ? 'Saving…' : 'Save agenda details'}
          </button>
        </>
      )}
      {message && <p role="status" className="mt-2 text-xs text-primary">{message}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
    </form>
  )
}
