import LoadingSkeleton from '../components/LoadingSkeleton.jsx'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import MemberLayout from '../components/MemberLayout.jsx'
import { getAccount } from '../lib/mockAuth.js'
import { getPathwayMembers, getPathways, STATUS_LABELS } from '../lib/pathwaysStore.js'
import { getMeetingSpeeches } from '../lib/meetingSpeeches.js'
import { supabase } from '../lib/supabaseClient.js'

export default function PathwayProgressPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    const clubId = getAccount()?.clubId
    Promise.all([getPathwayMembers(clubId), getPathways(clubId), getMeetingSpeeches(),
      supabase.from('pathway_entries').select('id,enrollment_id,title,level,status,project_name').eq('club_id', clubId).order('level')])
      .then(([members, paths, speeches, entries]) => {
        if (entries.error) throw entries.error
        if (active) setData({ members, paths, speeches, entries: entries.data ?? [] })
      }).catch((err) => { if (active) setError(err.message) })
    return () => { active = false }
  }, [])
  return <MemberLayout>
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link to="/excom-dashboard" className="text-sm font-semibold text-primary">← ExCom dashboard</Link>
      <h1 className="mt-4 text-2xl font-extrabold text-ink">Pathway Progress</h1>
      <p className="mt-2 text-sm text-ink/60">Every member’s enrolled pathways, recorded progress, and speech projects declared for meetings.</p>
      <Link to="/manage-pathways" className="mt-3 inline-block text-sm font-semibold text-primary">Manage pathways and progress records →</Link>
      {error && <p role="alert" className="mt-5 text-sm text-red-700">{error}</p>}
      {!data && !error && <LoadingSkeleton compact layout="table" label="Loading pathway progress" />}
      {data && !data.members.length && <p className="mt-5 text-sm">No members are recorded yet.</p>}
      {data?.members.map((member) => {
        const paths = data.paths.filter((path) => path.member_id === member.id)
        const speeches = data.speeches.filter((speech) => speech.speaker_email.toLowerCase() === member.email?.toLowerCase())
        return <section key={member.id} className="mt-5 rounded-3xl border border-accent/30 bg-white p-5">
          <h2 className="text-lg font-bold text-ink">{member.name}</h2>
          {!paths.length && <p className="mt-2 text-sm text-ink/60">No pathways recorded.</p>}
          {paths.map((path) => <div key={path.id} className="mt-3">
            <h3 className="font-semibold text-ink">{path.path_name} · Level {path.current_level} · {STATUS_LABELS[path.status] || path.status}</h3>
            <ul className="mt-2 space-y-1 text-sm text-ink/70">
              {data.entries.filter((entry) => entry.enrollment_id === path.id).map((entry) => <li key={entry.id}>Level {entry.level} · {entry.title}{entry.project_name ? ` — ${entry.project_name}` : ''} · {STATUS_LABELS[entry.status] || entry.status}</li>)}
            </ul>
          </div>)}
          <h3 className="mt-4 text-sm font-semibold text-ink">Meeting speech projects</h3>
          {!speeches.length ? <p className="mt-1 text-sm text-ink/60">No speech details declared for current assignments.</p> : <ul className="mt-2 space-y-2 text-sm text-ink/70">
            {speeches.map((speech) => <li key={`${speech.meeting_id}-${speech.role_id}`}><Link to={`/roles?meeting=${speech.meeting_id}`} className="font-semibold text-primary">{speech.meeting_date} · {speech.meeting_label}</Link> — {speech.path_name} · Level {speech.level} · Project {speech.project_number}</li>)}
          </ul>}
        </section>
      })}
    </div>
  </MemberLayout>
}
