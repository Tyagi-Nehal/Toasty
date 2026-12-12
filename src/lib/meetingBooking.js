import { clubDate } from './clubSchedule.js'

export const DEFAULT_BOOKING_MEETING_COUNT = 1
export const MAX_BOOKING_MEETING_COUNT = 52

export function isBookingMeetingCount(value) {
  return Number.isInteger(value) && value >= 1 && value <= MAX_BOOKING_MEETING_COUNT
}

// Today's meeting counts in the club's timezone, regardless of device location.
export function getUpcomingBookingMeetings(meetings, count = DEFAULT_BOOKING_MEETING_COUNT, now = new Date(), timeZone = 'UTC') {
  if (!isBookingMeetingCount(count)) return []
  const today = clubDate(timeZone, now)
  return meetings
    .filter((meeting) => !meeting.cancelled && meeting.date && meeting.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
    .slice(0, count)
}
