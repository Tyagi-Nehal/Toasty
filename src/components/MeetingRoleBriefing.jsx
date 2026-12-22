import { useEffect, useState } from 'react'
import SkeletonText from './SkeletonText.jsx'
import LoadingSkeleton from './LoadingSkeleton.jsx'
import { getMeetingRoleBriefing } from '../lib/meetingIntroductions.js'
import { getRoleDefinition } from '../data/roleCatalog.js'
import { speakerPairNumbers } from '../lib/speakerPairs.js'

const introductionCardClass = 'rounded-2xl bg-cream p-4'

function introducesRole(hostRole, roleId) {
  switch (hostRole) {
    case 'saa': return roleId === 'po'
    case 'po': return roleId === 'tmod'
    case 'tmod': return ['ge', 'ttm'].includes(roleId) || /^(speaker|evaluator)-[1-9]\d*$/.test(roleId)
    case 'ge': return ['timer', 'ah-counter', 'grammarian', 'listener'].includes(roleId)
    default: return false
  }
}

export function IntroductionCardsSkeleton({ roleIds, candidates, pairNumbers = speakerPairNumbers(candidates) }) {
  const targets = candidates.filter((roleId) => !roleIds.includes(roleId) && roleIds.some((host) => introducesRole(host, roleId)))
  if (!targets.length) {
    return <p className="mt-1 text-sm text-ink/60">You won’t be introducing anyone at this meeting.</p>
  }
  return <LoadingSkeleton compact label="Loading meeting introductions">
    <div className="space-y-4">
      {targets.map((roleId) => <div key={roleId} className={introductionCardClass}>
        <p className="font-semibold"><SkeletonText>{getRoleDefinition(roleId, pairNumbers)?.name} · Role player</SkeletonText></p>
        <p className="mt-2 text-sm"><SkeletonText>Meeting introduction</SkeletonText></p>
        {roleId.startsWith('speaker-') && !roleIds.includes(roleId.replace('speaker-', 'evaluator-'))
          && <p className="mt-2 text-sm"><SkeletonText>Speech title</SkeletonText></p>}
      </div>)}
    </div>
  </LoadingSkeleton>
}

export default function MeetingRoleBriefing({ meeting }) {
  const ownRoles = meeting.myRoleIds ?? []
  const introduces = ownRoles.some((role) => ['saa', 'po', 'tmod', 'ge'].includes(role))
  const shouldLoad = !meeting.cancelled && introduces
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

  const introductions = shouldLoad ? (records ?? []).filter((record) =>
    typeof record.introduction === 'string' && !ownRoles.includes(record.role_id),
  ) : []
  const pairNumbers = speakerPairNumbers(Object.keys(meeting.roles))
  const loading = shouldLoad && records === null && !error

  return (
    <section aria-labelledby={`meeting-introductions-${meeting.id}`} className="mt-6 rounded-3xl border border-primary/30 bg-white p-5">
      <h2 id={`meeting-introductions-${meeting.id}`} className="text-lg font-bold text-ink">Your meeting introductions</h2>
      {(!introduces || (!loading && !error && !introductions.length)) && (
        <p className="mt-1 text-sm text-ink/60">You won’t be introducing anyone at this meeting.</p>
      )}
       {loading && <IntroductionCardsSkeleton roleIds={ownRoles} pairNumbers={pairNumbers}
        candidates={Object.entries(meeting.roles ?? {}).filter(([, role]) => ['taken', 'auto'].includes(role.status)).map(([roleId]) => roleId)} />}
      {error && shouldLoad && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      {introductions.length > 0 && (
        <div className="mt-4 space-y-4">
          {introductions.map((record) => (
            <article key={record.role_id} className={introductionCardClass}>
              <h3 className="font-semibold text-ink">{getRoleDefinition(record.role_id, pairNumbers)?.name ?? record.role_id} · {record.name || 'TBD'}</h3>
              <p className="mt-2 whitespace-pre-wrap text-sm text-ink/70">
                {record.introduction.trim() || `${record.name || 'This role-taker'} hasn’t added an introduction yet.`}
              </p>
              {record.role_id.startsWith('speaker-') && !ownRoles.includes(record.role_id.replace('speaker-', 'evaluator-')) && <p className="mt-2 text-sm text-ink/70">Speech title: {record.speech_title || 'Not added yet'}</p>}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
