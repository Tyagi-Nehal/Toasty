import { useEffect,useState } from 'react'
import { getMeetingRoleBriefing,saveSpeechTitle } from '../lib/meetingIntroductions.js'
export default function SpeechTitleForm({meeting,roleId}){
 const [title,setTitle]=useState(''),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('')
 useEffect(()=>{let active=true;getMeetingRoleBriefing(meeting.id).then((rows)=>{if(active)setTitle(rows.find((row)=>row.role_id===roleId)?.speech_title??'')}).catch((err)=>{if(active)setError(err.message)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[meeting.id,roleId])
 async function save(event){event.preventDefault();setSaving(true);setError('');setMessage('');try{await saveSpeechTitle(meeting.id,roleId,title);setMessage('Speech title saved. Your TMOD and evaluator can now see it.')}catch(err){setError(err.message)}finally{setSaving(false)}}
 if(meeting.cancelled)return null
 return <form onSubmit={save} className="mt-4 border-t border-accent/20 pt-4"><label htmlFor={`speech-title-${meeting.id}-${roleId}`} className="block text-sm font-semibold text-ink">Speech title</label><input id={`speech-title-${meeting.id}-${roleId}`} required maxLength={200} disabled={loading||saving} value={title} onChange={(event)=>{setTitle(event.target.value);setMessage('')}} className="mt-2 w-full rounded-lg border border-accent/30 bg-cream px-3 py-2 text-sm"/><button disabled={loading||saving} className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-cream disabled:opacity-50">{saving?'Saving…':'Save speech title'}</button>{error&&<p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}{message&&<p role="status" className="mt-2 text-sm text-primary">{message}</p>}</form>
}
