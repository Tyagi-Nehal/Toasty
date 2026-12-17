import { supabase } from './supabaseClient.js'
export async function getMyIntroduction(){
 return (await getMyIntroductionRecord()) ?? ''
}
export async function getMyIntroductionRecord(){
 const {data,error}=await supabase.rpc('get_my_introduction')
 if(error)throw error
 return data ?? null
}
export async function saveMyIntroduction(introduction){
 const {error}=await supabase.rpc('save_my_introduction',{p_introduction:introduction})
 if(error)throw error
 window.dispatchEvent(new Event('toasty-introduction-saved'))
}
export async function getMeetingRoleBriefing(meetingId){
 const {data,error}=await supabase.rpc('get_meeting_role_briefing',{p_meeting_id:meetingId})
 if(error)throw error
 return data??[]
}
export async function saveSpeechTitle(meetingId,roleId,title){
 const {error}=await supabase.rpc('save_meeting_speech_title',{p_meeting_id:meetingId,p_role_id:roleId,p_title:title})
 if(error)throw error
 window.dispatchEvent(new Event('toasty-speech-details-saved'))
}
