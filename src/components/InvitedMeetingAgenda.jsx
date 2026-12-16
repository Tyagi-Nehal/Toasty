import LoadingSkeleton from './LoadingSkeleton.jsx'
import { useEffect, useState } from 'react'
import { useAgendaDetailsUpdates } from '../lib/useAgendaDetailsUpdates.js'
import { getAgenda, mergeAgendaDetails, syncAgendaWithRoleBoard } from '../lib/mockAgendaStore.js'

export default function InvitedMeetingAgenda({ meetingId, meeting }) {
  const [agenda, setAgenda] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(()=>{
    let active=true
    getAgenda(meetingId).then(async(data)=>{const synced=data && meeting ? await syncAgendaWithRoleBoard(meetingId,data,{meeting,readOnly:true}) : data;if(active)setAgenda(synced)}).catch((err)=>{if(active)setError(err.message)}).finally(()=>{if(active)setLoading(false)})
    return ()=>{active=false}
  },[meetingId,meeting])
  useAgendaDetailsUpdates(loading ? null : meetingId, (latest) => {
    if (latest.meetingId === meetingId) setAgenda((current) => mergeAgendaDetails(current, latest))
  })
  return <details className="mt-5 rounded-3xl border border-accent/30 bg-white p-5">
    <summary className="cursor-pointer font-semibold text-primary">View meeting agenda</summary>
    {loading ? <LoadingSkeleton compact layout="agenda" label="Loading agenda" /> : error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : !agenda ? <p className="mt-3 text-sm text-ink/60">The agenda has not been prepared yet.</p> : <>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="font-semibold">Theme</dt><dd>{agenda.theme || 'To be announced'}</dd></div>
        <div><dt className="font-semibold">Word of the Day</dt><dd>{agenda.wordOfDay || 'To be announced'}{agenda.meaning ? ` — ${agenda.meaning}` : ''}</dd></div>
        <div><dt className="font-semibold">Mode</dt><dd>{agenda.meetingMode}</dd></div>
        {agenda.meetingMode !== 'Online' && <div><dt className="font-semibold">Venue</dt><dd>{agenda.venue || 'To be announced'}</dd></div>}
        {agenda.meetingMode !== 'Offline' && <div><dt className="font-semibold">Meeting link</dt><dd>{/^https?:\/\//i.test(agenda.meetingLink) ? <a className="text-primary underline" href={agenda.meetingLink} target="_blank" rel="noreferrer">Join meeting</a> : 'To be announced'}</dd></div>}
      </dl>
      {agenda.items?.length > 0 && <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Time</th><th className="p-2">Segment</th><th className="p-2">Role player</th></tr></thead><tbody>{agenda.items.map((item)=><tr key={item.id} className="border-t border-accent/20"><td className="whitespace-nowrap p-2">{item.startTime} – {item.endTime}</td><td className="whitespace-pre-line p-2">{item.segment}</td><td className="whitespace-pre-line p-2">{item.name || item.rolePlayer}</td></tr>)}</tbody></table></div>}
    </>}
  </details>
}
