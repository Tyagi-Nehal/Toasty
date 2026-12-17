import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import { useAuth } from '../lib/AuthContext.jsx'
import { getMyIntroduction } from '../lib/meetingIntroductions.js'
export default function CompleteProfilePrompt(){
 const {account,loading}=useAuth(),email=account?.email
 const eligible=!loading && ['approved','guest'].includes(account?.status)
 const [missing,setMissing]=useState(false),[dismissed,setDismissed]=useState(false)
 useEffect(()=>{
  setMissing(false);setDismissed(email?sessionStorage.getItem(`toasty_intro_prompt_${email}`)==='dismissed':false)
  if(!email || !eligible)return
  let active=true
  const check=()=>getMyIntroduction().then((intro)=>{if(active)setMissing(!intro.trim())}).catch(()=>{})
  check();window.addEventListener('toasty-introduction-saved',check)
  return()=>{active=false;window.removeEventListener('toasty-introduction-saved',check)}
 },[email,eligible])
 function dismiss(){
  setDismissed(true)
  sessionStorage.setItem(`toasty_intro_prompt_${email}`,'dismissed')
 }
 if(!missing || dismissed || !eligible)return null
 return <aside aria-label="Complete your profile" className="fixed right-4 top-20 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-accent/40 bg-white p-4 shadow-xl">
  <button type="button" aria-label="Dismiss profile reminder" onClick={dismiss} className="absolute right-2 top-2 rounded-full p-1 text-ink/50"><X size={16}/></button>
  <Link to="/profile#introduction" onClick={dismiss} className="block pr-5"><p className="font-bold text-primary">Complete your profile</p><p className="mt-2 text-sm text-ink/70">Add your introduction so your meeting hosts know how to introduce you.</p></Link>
 </aside>
}
