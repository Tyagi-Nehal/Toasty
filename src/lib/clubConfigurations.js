import { agendaDurations, isAgendaDurations } from './agendaDefaults.js'
import { supabase } from './supabaseClient.js'
import { getAccount } from './mockAuth.js'
import { DEFAULT_BOOKING_MEETING_COUNT, isBookingMeetingCount } from './meetingBooking.js'
import { clockInput, WEEKDAYS } from './clubSchedule.js'
import { DEFAULT_SPEAKER_COUNT, isSpeakerCount } from '../data/roleCatalog.js'

export async function getClubConfigurations(clubId = getAccount()?.clubId) {
  if (!clubId) throw new Error('Select a club before loading its configurations.')
  const [{ data, error }, club] = await Promise.all([
    supabase.from('club_configurations').select('*').eq('club_id', clubId).maybeSingle(),
    supabase.from('clubs').select('meeting_day, meeting_time, meeting_location, timezone').eq('id', clubId).single(),
  ])
  if (error || club.error) throw new Error('Could not load club configurations. Please try again.')
  return {
    agendaDurations: agendaDurations(data?.agenda_durations),
    bookingMeetingCount: data?.booking_meeting_count ?? DEFAULT_BOOKING_MEETING_COUNT,
    defaultSpeakerCount: data?.default_speaker_count ?? DEFAULT_SPEAKER_COUNT,
    regularMeetingDay: data?.regular_meeting_day ?? club.data.meeting_day ?? '',
    regularMeetingTime: clockInput(data?.regular_meeting_time ?? club.data.meeting_time),
    timezone: club.data.timezone,
    venue: club.data.meeting_location ?? '',
    updatedAt: data?.updated_at ?? null,
  }
}

export async function saveClubConfigurations({ bookingMeetingCount, regularMeetingDay, regularMeetingTime, defaultSpeakerCount }, clubId = getAccount()?.clubId) {
  if (!clubId || !isBookingMeetingCount(bookingMeetingCount) || !isSpeakerCount(defaultSpeakerCount) || !WEEKDAYS.includes(regularMeetingDay) || !clockInput(regularMeetingTime)) {
    throw new Error('Choose 1–52 upcoming meetings, a positive speaker count, a regular meeting day, and a valid meeting time.')
  }
  const { error } = await supabase.rpc('save_club_configurations', {
    p_default_speaker_count: defaultSpeakerCount,
    p_booking_meeting_count: bookingMeetingCount,
    p_regular_meeting_day: regularMeetingDay,
    p_regular_meeting_time: regularMeetingTime,
  })
  if (error) throw new Error('Could not save configurations. Check your VPE permissions and try again.')
  return getClubConfigurations(clubId)
}

export async function saveAgendaDefaults(durations) {
  if (!isAgendaDurations(durations)) throw new Error('Choose whole minutes between 1 and 180 for every segment.')
  const { error } = await supabase.rpc('save_club_agenda_defaults', { p_durations: durations })
  if (error) throw new Error('Could not save agenda defaults. Please try again.')
}
