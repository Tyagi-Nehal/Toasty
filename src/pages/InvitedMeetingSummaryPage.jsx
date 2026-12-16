import LoadingSkeleton from '../components/LoadingSkeleton.jsx'
import { useEffect, useState } from 'react'
import { useInvitation } from '../lib/InvitationContext.jsx'
import { getMeetingSpeeches } from '../lib/meetingSpeeches.js'
import { getMeetingPhotosView } from '../lib/mockPhotoStore.js'
import MemberLayout from '../components/MemberLayout.jsx'
import MeetingDateSelect from '../components/MeetingDateSelect.jsx'

export default function InvitedMeetingSummaryPage({kind}) {
  const invitation=useInvitation()
  const [records,setRecords]=useState(null)
  const [error,setError]=useState('')
  const meeting=invitation.meetings.find((item)=>item.id===invitation.meetingId)
  useEffect(()=>{
    let active=true
    const request=kind==='pathways' ? getMeetingSpeeches(meeting.id) : getMeetingPhotosView(meeting).then((data)=>data?.certificates??[])
    request.then((data)=>{if(active)setRecords(data)}).catch((err)=>{if(active)setError(err.message)})
    return ()=>{active=false}
  },[kind,meeting])
  return <MemberLayout><div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
    <h1 className="text-2xl font-extrabold text-ink">{kind==='pathways'?'Pathways':'Achievements'}</h1>
    <MeetingDateSelect meetings={invitation.meetings} value={meeting.id} onChange={invitation.select} />
    {error ? <p role="alert" className="mt-5 text-sm text-red-700">{error}</p> : !records ? <LoadingSkeleton compact layout={kind === 'pathways' ? 'cards' : 'awards'} label={`Loading ${kind}`} /> : !records.length ? <div className="mt-6 rounded-3xl border border-accent/30 bg-white p-6 text-sm text-ink/60">{kind==='pathways'?'No speech details are available for your assigned speaker or evaluator roles in this meeting.':'No awards or certificates have been published for this meeting.'}</div> : <div className="mt-6 space-y-4">{records.map((record)=><article key={record.id ?? record.role_id} className="rounded-3xl border border-accent/30 bg-white p-6">
      {kind==='pathways'?<><h2 className="font-bold text-ink">{record.speaker_name} · {record.path_name}</h2><p className="mt-2 text-sm text-ink/60">Level {record.level} · Project {record.project_number}</p></>:<><h2 className="font-bold text-ink">{record.category}</h2><p className="mt-2 text-sm">{record.winnerName}</p>{record.certificateSrc && <a href={record.certificateSrc} className="mt-3 inline-block text-sm font-semibold text-primary" target="_blank" rel="noreferrer">View certificate →</a>}</>}
    </article>)}</div>}
  </div></MemberLayout>
}
