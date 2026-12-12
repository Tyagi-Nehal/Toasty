import { useEffect, useState } from 'react'
import { getMeetingRoleBriefing } from '../lib/meetingIntroductions.js'
import { getRoleDefinition } from '../data/roleCatalog.js'
export default function MeetingRoleBriefing({meeting}){
 const [records,setRecords]=useState([]),[error,setError]=useState('')
 useEffect(()=>{let active=true;const load=()=>getMeetingRoleBriefing(meeting.id).then((data)=>{if(active){setRecords(data);setError('')}}).catch((err)=>{if(active)setError(err.message)});load();window.addEventListener('focus',load);window.addEventListener('toasty-speech-details-saved',load);return()=>{active=false;window.removeEventListener('focus',load);window.removeEventListener('toasty-speech-details-saved',load)}},[meeting.id])
 if(meeting.cancelled || !meeting.myRoleIds?.length)return null
 if(!records.length && !error)return null
 return <section aria-label="Meeting introductions and speech titles" className="mt-6 rounded-3xl border border-primary/30 bg-white p-5"><h2 className="text-lg font-bold text-ink">Your meeting introductions</h2><p className="mt-1 text-sm text-ink/60">Introductions and speech information for the role players you’ll introduce or evaluate.</p>
 {error&&<p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
 <div className="mt-4 space-y-4">{records.map((record)=><article key={record.role_id} className="rounded-2xl bg-cream p-4"><h3 className="font-semibold text-ink">{getRoleDefinition(record.role_id)?.name??record.role_id} · {record.name||'TBD'}</h3>
 {record.introduction!==null&&<p className="mt-2 whitespace-pre-wrap text-sm text-ink/70">{record.introduction.trim()||`${record.name||'This role-taker'} hasn’t added an introduction yet.`}</p>}
 {record.role_id.startsWith('speaker-')&&<><p className="mt-2 text-sm text-ink/70">Speech title: {record.speech_title||'Not added yet'}</p>{record.path_name&&<p className="mt-1 text-sm text-ink/70">{record.path_name} · Level {record.level} · Project {record.project_number}</p>}</>}
 </article>)}</div></section>
}
