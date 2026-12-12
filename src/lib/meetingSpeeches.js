import { supabase } from './supabaseClient.js'
export async function getMeetingSpeeches(meetingId = null) {
  const { data, error } = await supabase.rpc('get_meeting_speeches', { p_meeting_id: meetingId })
  if (error) throw error
  return data ?? []
}
export async function saveMeetingSpeech(meetingId, roleId, form) {
  const { error } = await supabase.rpc('save_meeting_speech', {
    p_meeting_id: meetingId, p_role_id: roleId, p_enrollment_id: form.enrollmentId,
    p_level: Number(form.level), p_project_number: Number(form.projectNumber),
  })
  if (error) throw error
}
export async function saveGuestMeetingSpeech(meetingId, roleId, form) {
  const { error } = await supabase.rpc('save_guest_meeting_speech', {
    p_meeting_id: meetingId, p_role_id: roleId, p_path_name: form.enrollmentId,
    p_level: Number(form.level), p_project_number: Number(form.projectNumber),
  })
  if (error) throw error
}
