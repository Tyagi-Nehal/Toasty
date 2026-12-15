import { clubDate } from './clubSchedule.js'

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

export function defaultAgendaMeeting(meetings, now = new Date()) {
  const timeZone = meetings.find((meeting) => meeting.timezone)?.timezone
  const today = timeZone ? clubDate(timeZone, now)
    : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const ordered = sortAgendaMeetings(meetings)
  return ordered.find((m) => !m.cancelled && m.date > today)
    ?? ordered.find((m) => !m.cancelled && m.date === today)
    ?? ordered.filter((m) => !m.cancelled).at(-1)
    ?? ordered.at(-1)
}
