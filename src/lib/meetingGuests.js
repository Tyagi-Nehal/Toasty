import { supabase } from './supabaseClient.js'
import { getAccount } from './mockAuth.js'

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
  const { error } = await supabase.from('meeting_guests').upsert({
    meeting_id: meetingId, club_id: getAccount()?.clubId, designation: form.designation,
    name: form.name.trim(), email: form.email.trim().toLowerCase(), revoked_at: null,
  }, { onConflict: 'meeting_id,email' })
  if (error) throw error
}
export async function revokeMeetingGuest(id) {
  const { error } = await supabase.from('meeting_guests').update({ revoked_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}
export function roleAssignees(members, guests) {
  const choices = new Map((members ?? []).map((member) => [member.email.toLowerCase(), member]))
  for (const guest of guests ?? []) if (!choices.has(guest.email.toLowerCase())) choices.set(guest.email.toLowerCase(), guest)
  return [...choices.values()].sort((a, b) => a.name.localeCompare(b.name))
}
