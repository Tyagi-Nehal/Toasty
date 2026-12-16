import LoadingSkeleton from '../components/LoadingSkeleton.jsx'
import { useEffect, useState } from 'react'
import MemberLayout from '../components/MemberLayout.jsx'
import { getClubConfigurations, saveAgendaDefaults } from '../lib/clubConfigurations.js'
import { AGENDA_SEGMENTS, isAgendaDurations } from '../lib/agendaDefaults.js'

export default function AgendaDefaultsPage() {
  const [durations, setDurations] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  useEffect(() => {
    let active = true
    getClubConfigurations().then((settings) => { if (active) setDurations(settings.agendaDurations) })
      .catch((err) => { if (active) setError(err.message) })
    return () => { active = false }
  }, [])
  async function save(event) {
    event.preventDefault()
    if (!isAgendaDurations(durations)) { setError('Choose whole minutes between 1 and 180 for every segment.'); return }
    setSaving(true); setError(''); setMessage('')
    try {
      await saveAgendaDefaults(durations)
      setMessage('Agenda defaults saved.')
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  return <MemberLayout>
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="mt-4 text-2xl font-extrabold text-ink">Agenda Defaults</h1>
      <p className="mt-2 text-sm text-ink/60">Durations apply when generating or resetting an agenda. Existing agendas keep their timings until you regenerate them.</p>
      <p className="mt-2 text-sm text-ink/60">Opening networking starts before the regular meeting time by its configured duration. Speaker segments repeat for each speaker on the role board.</p>
      {!durations && !error && <LoadingSkeleton compact spacing="mt-6" label="Loading agenda defaults">
        <div className="rounded-3xl border border-accent/30 bg-white p-6">
          <div className="grid gap-5 sm:grid-cols-2">
            {AGENDA_SEGMENTS.map(({ key, label }) => <div key={key} className="text-sm font-medium text-ink">
              {label} <span className="text-ink/50">(minutes)</span>
              <div className="skeleton-shimmer mt-2 h-[38px] rounded-lg" />
            </div>)}
          </div>
          <div className="skeleton-shimmer mt-6 h-10 w-44 rounded-full" />
        </div>
      </LoadingSkeleton>}
      {durations && <form onSubmit={save} className="mt-6 rounded-3xl border border-accent/30 bg-white p-6">
        <div className="grid gap-5 sm:grid-cols-2">
          {AGENDA_SEGMENTS.map(({ key, label }) => <label key={key} htmlFor={`duration-${key}`} className="text-sm font-medium text-ink">
            {label} <span className="text-ink/50">(minutes)</span>
            <input id={`duration-${key}`} type="number" min="1" max="180" step="1" required disabled={saving} value={durations[key]}
              onChange={(event) => { setDurations({ ...durations, [key]: event.target.value === '' ? '' : Number(event.target.value) }); setMessage('') }}
              className="mt-2 block w-full rounded-lg border border-accent/30 bg-cream px-3 py-2 focus:border-primary focus:outline-none disabled:opacity-60" />
          </label>)}
        </div>
        <button type="submit" disabled={saving} className="mt-6 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-cream disabled:opacity-40">{saving ? 'Saving…' : 'Save agenda defaults'}</button>
      </form>}
      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="mt-4 text-sm text-primary">{message}</p>}
    </div>
  </MemberLayout>
}
