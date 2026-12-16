import { clockMinutes, clubDate, clubTime } from './clubSchedule.js'

export const MEETING_MODES = ['Online', 'Offline', 'Hybrid']

export function hasVenue(mode) {
  return mode === 'Offline' || mode === 'Hybrid'
}

export function hasMeetingLink(mode) {
  return mode === 'Online' || mode === 'Hybrid'
}

export function isMeetingLink(value) {
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname)
  } catch {
    return false
  }
}

export function prepareAgendaForPrint(draft, saved) {
  if (!saved || saved.meetingId !== draft.meetingId) {
    throw new Error('Could not load the latest agenda. Try printing again.')
  }

  // Keep edits from this editor while fetching newer role-holder values
  // for fields the VPE has not changed.
  const agenda = { ...draft }
  for (const [field, previous] of Object.entries(draft._original ?? {})) {
    if (draft[field] === previous) agenda[field] = saved[field]
  }
  if (hasMeetingLink(agenda.meetingMode)) {
    agenda.meetingLink = agenda.meetingLink?.trim()
    if (!isMeetingLink(agenda.meetingLink)) {
      throw new Error('Add a valid meeting link starting with https:// or http:// before printing this agenda.')
    }
  }
  if (!agenda.theme?.trim() || !agenda.wordOfDay?.trim()) {
    throw new Error('Fill in the Theme and Word of the Day before printing.')
  }
  return agenda
}

export function sortAgendaMeetings(meetings) {
  return [...meetings].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.id - b.id)
}

const minutesPerDay = 24 * 60
const gracePeriodMs = 60 * 60 * 1000

export function agendaRolloverTime(meeting, agenda) {
  const end = clockMinutes(agenda?.overallEndTime)
    ?? clockMinutes(agenda?.items?.at(-1)?.endTime)
  if (!meeting.date || end === null) return null

  const scheduledStart = clockMinutes(meeting.time)
  const agendaStart = clockMinutes(agenda?.overallStartTime) ?? scheduledStart
  let endMinutes = end
  if (agendaStart !== null) {
    // Networking may start on the previous date for a midnight meeting.
    // Anchor the agenda start to the day nearest the scheduled start.
    let start = agendaStart
    if (scheduledStart !== null && agendaStart - scheduledStart > minutesPerDay / 2) start -= minutesPerDay
    if (scheduledStart !== null && scheduledStart - agendaStart > minutesPerDay / 2) start += minutesPerDay
    endMinutes = start + (end - agendaStart + minutesPerDay) % minutesPerDay
  }

  return clubTime(meeting.date, meeting.timezone || 'UTC', endMinutes).getTime() + gracePeriodMs
}

function isCurrentOrUpcoming(meeting, now) {
  if (meeting.cancelled || !meeting.date) return false
  const cutoff = meeting.agendaRolloverAt
  if (cutoff != null) return now.getTime() < cutoff
  return meeting.date >= clubDate(meeting.timezone, now)
}

export function nextCalendarMeeting(meetings, now = new Date()) {
  return sortAgendaMeetings(meetings).find((meeting) => isCurrentOrUpcoming(meeting, now))
}

export function defaultAgendaMeeting(meetings, now = new Date()) {
  const ordered = sortAgendaMeetings(meetings)
  return ordered.find((meeting) => isCurrentOrUpcoming(meeting, now))
    ?? ordered.findLast((meeting) => !meeting.cancelled)
    ?? ordered.at(-1)
}
