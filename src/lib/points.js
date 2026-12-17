import { clockMinutes, clubTime } from './clubSchedule.js'

export function getDeclinePenalty(hoursUntilMeeting) {
  if (hoursUntilMeeting >= 48) {
    return { points: 0, label: 'No points will be deducted.' }
  }
  if (hoursUntilMeeting >= 24) {
    return { points: -2, label: 'You will lose 2 points.' }
  }
  return { points: -4, label: 'You will lose 4 points.' }
}

export function isUnfilledRole(role) {
  return !['taken', 'auto'].includes(role.status) || !role.takenBy?.trim() || role.takenBy.trim().toUpperCase() === 'TBD'
}

export function getMeetingDateTime(meeting) {
  const minutes = clockMinutes(meeting?.time)
  return meeting?.date && minutes !== null ? clubTime(meeting.date, meeting.timezone || 'UTC', minutes) : null
}

export function vpeFinalizationScore(meeting, finalizedAt) {
  const start = getMeetingDateTime(meeting)
  const roles = Object.values(meeting?.roles ?? {})
  const submitted = new Date(finalizedAt).getTime()
  if (!start || !roles.length || meeting.cancelled || !Number.isFinite(submitted) || submitted > start.getTime() - 12 * 60 * 60 * 1000) return 0
  const missing = roles.filter(isUnfilledRole).length
  return Math.max(0, 20 - 2 * missing)
}
