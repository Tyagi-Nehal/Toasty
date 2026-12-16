import { useEffect, useState } from 'react'
import LoadingSkeleton from './LoadingSkeleton.jsx'
import { getMeetingRoleBriefing } from '../lib/meetingIntroductions.js'
import { getRoleDefinition } from '../data/roleCatalog.js'

const introducingRoles = ['saa', 'po', 'tmod', 'ge']

export default function MeetingRoleBriefing({ meeting }) {
  const ownRoles = meeting.myRoleIds ?? []
  const introduces = ownRoles.some((role) => introducingRoles.includes(role))
  const evaluates = ownRoles.some((role) => /^evaluator-[1-9]\d*$/.test(role))
  const shouldLoad = !meeting.cancelled && (introduces || evaluates)
  const [records, setRecords] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!shouldLoad) {
      setRecords(null)
      setError('')
      return
    }

    let active = true
    function load() {
      getMeetingRoleBriefing(meeting.id).then((data) => {
        if (active) {
          setRecords(data)
          setError('')
        }
      }).catch((err) => { if (active) setError(err.message) })
    }

    load()
    window.addEventListener('focus', load)
    window.addEventListener('toasty-speech-details-saved', load)
    return () => {
      active = false
      window.removeEventListener('focus', load)
      window.removeEventListener('toasty-speech-details-saved', load)
    }
  }, [meeting.id, shouldLoad])

  if (meeting.cancelled || !ownRoles.length) return null

  // The briefing also returns the caller’s own speech for the title editor.
  const otherRolePlayers = shouldLoad ? (records ?? []).filter((record) => !ownRoles.includes(record.role_id)) : []
  const hasIntroductions = otherRolePlayers.some((record) => record.introduction !== null)
  const loading = shouldLoad && records === null && !error

  return (
    <section aria-labelledby={`meeting-introductions-${meeting.id}`} className="mt-6 rounded-3xl border border-primary/30 bg-white p-5">
      <h2 id={`meeting-introductions-${meeting.id}`} className="text-lg font-bold text-ink">Your meeting introductions</h2>
      {(!introduces || (!loading && !error && !hasIntroductions)) && (
        <p className="mt-1 text-sm text-ink/60">You won’t be introducing anyone at this meeting.</p>
      )}
      {loading && <LoadingSkeleton compact label="Loading meeting introductions" />}
      {error && shouldLoad && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      {otherRolePlayers.length > 0 && (
        <div className="mt-4 space-y-4">
          {otherRolePlayers.map((record) => (
            <article key={record.role_id} className="rounded-2xl bg-cream p-4">
              <h3 className="font-semibold text-ink">{getRoleDefinition(record.role_id)?.name ?? record.role_id} · {record.name || 'TBD'}</h3>
              {record.introduction !== null && <p className="mt-2 whitespace-pre-wrap text-sm text-ink/70">
                {record.introduction.trim() || `${record.name || 'This role-taker'} hasn’t added an introduction yet.`}
              </p>}
              {record.role_id.startsWith('speaker-') && <>
                <p className="mt-2 text-sm text-ink/70">Speech title: {record.speech_title || 'Not added yet'}</p>
                {record.path_name && <p className="mt-1 text-sm text-ink/70">{record.path_name} · Level {record.level} · Project {record.project_number}</p>}
              </>}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
