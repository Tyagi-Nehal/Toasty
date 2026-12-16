import LoadingSkeleton from './LoadingSkeleton.jsx'
import { useEffect, useState } from 'react'
import { getMyIntroduction, saveMyIntroduction } from '../lib/meetingIntroductions.js'
export default function ProfileIntroduction(){
 const [value,setValue]=useState(''),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('')
 useEffect(()=>{let active=true;getMyIntroduction().then((data)=>{if(active)setValue(data)}).catch((err)=>{if(active)setError(err.message)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[])
 async function save(event){event.preventDefault();setSaving(true);setError('');setMessage('');try{await saveMyIntroduction(value);setMessage('Introduction saved. Your meeting hosts can now see it.')}catch(err){setError(err.message)}finally{setSaving(false)}}
 return <section id="introduction" className="mt-6 scroll-mt-48 rounded-3xl border border-accent/30 bg-white p-6">
  <h2 className="text-lg font-bold text-ink">My introduction</h2><p className="mt-2 text-sm text-ink/60">Share how you’d like to be introduced at meetings. This is shown to the role-takers responsible for introducing you.</p>
  {loading?<LoadingSkeleton compact label="Loading introduction">
    <div className="skeleton-shimmer h-5 w-28 rounded" /><div className="skeleton-shimmer mt-2 h-32 rounded-xl" /><div className="skeleton-shimmer mt-4 h-9 w-32 rounded-full" />
  </LoadingSkeleton>:<form onSubmit={save}><label htmlFor="profile-introduction" className="mt-4 block text-sm font-medium text-ink">Introduction</label><textarea id="profile-introduction" maxLength={2000} rows={5} value={value} disabled={saving} onChange={(event)=>{setValue(event.target.value);setMessage('')}} className="mt-2 w-full rounded-xl border border-accent/30 bg-cream px-3 py-2 text-sm" placeholder="What would you like your meeting hosts to share about you?" /><p className="mt-1 text-xs text-ink/50">{value.length}/2000 characters</p><button disabled={saving} className="mt-4 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-cream disabled:opacity-50">{saving?'Saving…':'Save introduction'}</button></form>}
  {error&&<p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}{message&&<p role="status" className="mt-3 text-sm text-primary">{message}</p>}
 </section>
}
