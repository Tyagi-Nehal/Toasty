import { supabase } from './supabaseClient.js'
import { getAccount } from './mockAuth.js'
import { scoreGuestRegistration } from './mockPointsStore.js'

export async function getMyMeetingInvitations() {
  const { data, error } = await supabase.rpc('get_my_meeting_invitations')
  if (error) throw error
  return data ?? []
}
export async function getMeetingGuests(meetingId) {
  const { data, error } = await supabase.from('meeting_guests').select('id,meeting_id,designation,name,email')
    .eq('meeting_id', meetingId).is('revoked_at', null).order('name')
  if (error) throw error
  return (data ?? []).map((guest) => ({ ...guest, isGuest: true }))
}
export async function saveMeetingGuest(meetingId, form) {
  const clubId = getAccount()?.clubId
  const email = form.email.trim().toLowerCase()
  const values = { meeting_id: meetingId, club_id: clubId, designation: form.designation,
    name: form.name.trim(), email, revoked_at: null }
  const { data, error } = await supabase.from('meeting_guests')
    .upsert(values, { onConflict: 'meeting_id,email', ignoreDuplicates: true }).select('id').maybeSingle()
  if (error) throw error
  if (data) {
    await scoreGuestRegistration(meetingId, clubId, email)
    return
  }
  const updated = await supabase.from('meeting_guests').update(values)
    .eq('meeting_id', meetingId).eq('club_id', clubId).eq('email', email)
  if (updated.error) throw updated.error
}
export async function revokeMeetingGuest(id) {
  const { error } = await supabase.from('meeting_guests').update({ revoked_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}
export function roleAssignees(members, guests) {
  const choices = new Map((members ?? []).map((member) => [member.email.toLowerCase(), member]))
  for (const guest of guests ?? []) choices.set(guest.email.toLowerCase(), { ...choices.get(guest.email.toLowerCase()), ...guest, isGuest:true })
  return [...choices.values()].sort((a, b) => a.name.localeCompare(b.name))
}
export async function getInvitedAttendance(meetingId) {
  const {data,error}=await supabase.from('attendance').select('member_email,member_name,present').eq('meeting_id',meetingId)
  if(error)throw error
  return {roster:(data??[]).map((row)=>({email:row.member_email,name:row.member_name,present:row.present})),alreadySubmitted:Boolean(data?.length)}
}
export async function getMeetingGuestRoleNames(meetingId) {
  const {data,error}=await supabase.rpc('get_meeting_guest_role_names',{p_meeting_id:meetingId})
  if(error)throw error
  return data??[]
}
