import { getMeetingGuestRoleNames } from './meetingGuests.js'
// Per-meeting agenda — backed by Supabase (supabase/schema.sql,
// `agendas` table) so a VPE's edits are visible to members on their own
// devices, not just in the VPE's own browser (the earlier localStorage
// version was invisible cross-device — the exact gap meetings/roles had
// before that migration).
//
// Rows are a free-form ordered list stored as JSONB (not a separate rows
// table) since the VPE can add/remove them — a meeting can have a
// different number of speakers than the last one. Row shape:
//   { id, startTime, endTime, segment, rolePlayer, name, roleIds }
// roleIds records which real role(s) a row's Name reflects (empty for
// manually-added rows). Rows with roleIds get their name
// re-synced from the live role board on every load — see
// syncAgendaWithRoleBoard.
//
// Design note: text fields (theme, row names, etc.) are edited live via
// onChange in the UI. Writing to Supabase on every keystroke would be
// both slow and wasteful, so the page keeps the agenda in local React
// state for instant typing and calls `persistAgenda` on a short debounce
// after the user pauses — see AgendaEditorPage.jsx. Discrete actions
// (generate, add speaker, remove row, send) write immediately.

import { supabase } from './supabaseClient.js'
import { getMeeting } from './mockRolesStore.js'
import { getAccount, hasExcomRole } from './mockAuth.js'
import { hasMeetingLink, isMeetingLink } from './agendaDetails.js'
import { getClubConfigurations } from './clubConfigurations.js'
import { agendaDurations } from './agendaDefaults.js'
import { agendaStartMinutes } from './clubSchedule.js'
import { syncAgendaRoleItems } from './agendaRoleSync.js'

const LOG_KEY = 'toasty_agenda_history'
const MAX_LOG_ENTRIES = 25
const agendaWrites = new Map()

// Agenda names are always shown as first name + last initial (privacy/
// brevity, matching the club's real printed agendas) — a real account's
// full name (e.g. "Faizaan Naiman Naveed Nasir") is too long to print
// legibly across 20+ rows. Only applies to a real roster/role-board name;
// a manually-typed guest name (AgendaNameCell's "Other" field) is used
// exactly as typed, not run through this — see the reference agenda's
// own "DTM Aurobindo" (no last name at all) for why that has to stay a
// free-text field the VPE fully controls.
export function shortenName(fullName) {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length <= 1) return parts[0] ?? ''
  return `${parts[0]} ${parts[parts.length - 1][0]}.`
}

function logAction(message) {
  const entry = { id: crypto.randomUUID(), message, time: new Date().toISOString() }
  try {
    const raw = localStorage.getItem(LOG_KEY)
    const existing = raw ? JSON.parse(raw) : []
    localStorage.setItem(
      LOG_KEY,
      JSON.stringify([entry, ...existing].slice(0, MAX_LOG_ENTRIES)),
    )
  } catch {
    localStorage.setItem(LOG_KEY, JSON.stringify([entry]))
  }
}

export function getAgendaHistory() {
  try {
    const raw = localStorage.getItem(LOG_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

// Exported so the Agenda Editor can build a dropdown of real, always-valid
// time options from these instead of a free-text field — a raw text input
// let a mid-typed, not-yet-complete string (e.g. "5:0") get treated as a
// real value by rescheduleAgendaTimes below, which silently corrupted the
// stored overallStartTime to an unparseable string; the next keystroke's
// delta calculation then read that back as timeToMinutes(...) === 0
// (midnight, its zero-fallback), producing a multi-hour bogus shift across
// every row. A dropdown can only ever produce a complete, valid value, so
// this whole failure mode is now structurally impossible, not just guarded
// against.
export function timeToMinutes(time) {
  const match = (time ?? '').match(/(\d+):(\d+)\s*(AM|PM)/i)
  if (!match) return 0
  let [, hours, minutes, meridiem] = match
  hours = Number(hours) % 12
  if (meridiem.toUpperCase() === 'PM') hours += 12
  return hours * 60 + Number(minutes)
}

export function minutesToTime(totalMinutes) {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440
  let hours = Math.floor(normalized / 60)
  const minutes = normalized % 60
  const meridiem = hours >= 12 ? 'PM' : 'AM'
  hours = hours % 12 || 12
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${meridiem}`
}

// Called when the VPE changes the header's overall Start Time — shifts
// every row's start/end time by the same delta, preserving each row's
// own duration, instead of leaving every row's schedule stale relative
// to the new start (the header field used to be purely cosmetic, not
// connected to the row times at all). Only fires once the typed value
// is a fully valid "H:MM AM/PM" string — a free-text field means
// mid-typing states like "5:0" would otherwise trigger a garbage shift.
export function rescheduleAgendaTimes(agenda, newStartTime) {
  if (!/^\d{1,2}:\d{2}\s*(AM|PM)$/i.test((newStartTime ?? '').trim())) {
    return { ...agenda, overallStartTime: newStartTime }
  }
  const delta = timeToMinutes(newStartTime) - timeToMinutes(agenda.overallStartTime)
  if (delta === 0) return { ...agenda, overallStartTime: newStartTime }
  const shift = (time) => (time ? minutesToTime(timeToMinutes(time) + delta) : time)
  return {
    ...agenda,
    overallStartTime: newStartTime,
    overallEndTime: shift(agenda.overallEndTime),
    items: agenda.items.map((item) => ({
      ...item,
      startTime: shift(item.startTime),
      endTime: shift(item.endTime),
    })),
  }
}

// snake_case DB row -> camelCase object the pages work with.
function fromRow(row) {
  if (Array.isArray(row)) row = row[0]
  if (!row) return null
  return {
    meetingId: row.meeting_id,
    dateLabel: row.date_label ?? '',
    theme: row.theme ?? '',
    wordOfDay: row.word_of_day ?? '',
    meaning: row.meaning ?? '',
    venue: row.venue ?? '',
    meetingMode: row.meeting_mode ?? 'Offline',
    meetingLink: row.meeting_link ?? '',
    vpeOverriddenFields: row.vpe_overridden_fields ?? [],
    _detailsUpdatedAt: row.updated_at,
    _original: {
      theme: row.theme ?? '', wordOfDay: row.word_of_day ?? '', meaning: row.meaning ?? '',
      venue: row.venue ?? '', meetingMode: row.meeting_mode ?? 'Offline', meetingLink: row.meeting_link ?? '',
    },
    others: row.others ?? '',
    overallStartTime: row.overall_start_time ?? '',
    overallEndTime: row.overall_end_time ?? '',
    items: row.items ?? [],
    updatedAt: row.updated_at,
    sentAt: row.sent_at,
    sentSnapshot: row.sent_snapshot,
  }
}

// Keep locally synchronized schedule rows while refreshing their shared header.
export function mergeAgendaDetails(agenda, latest) {
  if (!agenda) return latest
  if (agenda.meetingId !== latest.meetingId || agenda._detailsUpdatedAt >= latest._detailsUpdatedAt) return agenda
  return {
    ...agenda,
    ...latest._original,
    _original: latest._original,
    _detailsUpdatedAt: latest._detailsUpdatedAt,
    vpeOverriddenFields: latest.vpeOverriddenFields,
    updatedAt: latest.updatedAt,
  }
}

// camelCase object -> snake_case row for writes.
function toRow(meetingId, agenda) {
  return {
    meeting_id: meetingId,
    date_label: agenda.dateLabel,
    theme: agenda.theme,
    word_of_day: agenda.wordOfDay,
    meaning: agenda.meaning,
    venue: agenda.venue,
    meeting_mode: agenda.meetingMode ?? 'Offline',
    meeting_link: agenda.meetingLink ?? '',
    others: agenda.others,
    overall_start_time: agenda.overallStartTime,
    overall_end_time: agenda.overallEndTime,
    items: agenda.items,
    updated_at: new Date().toISOString(),
    sent_at: agenda.sentAt ?? null,
    sent_snapshot: agenda.sentSnapshot ?? null,
    club_id: getAccount()?.clubId,
  }
}

export async function getAgenda(meetingId) {
  const { data, error } = await supabase
    .from('agendas')
    .select('*')
    .eq('meeting_id', meetingId)
    .maybeSingle()
  if (error) throw error
  return fromRow(data)
}

// Silent full-record upsert — no log entry. Used by the debounced
// autosave while the VPE is typing, and internally by the discrete
// actions below (which log separately).
export function persistAgenda(meetingId, agenda) {
  if (hasMeetingLink(agenda.meetingMode) && agenda.meetingLink && !isMeetingLink(agenda.meetingLink)) {
    return Promise.reject(new Error('Enter a valid meeting link starting with https:// or http://.'))
  }
  const pending = (agendaWrites.get(meetingId) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const { data, error } = await supabase.rpc('save_agenda_draft', {
      p_row: toRow(meetingId, agenda),
      p_original: agenda._original ?? null,
    })
    if (error) throw error
    const saved = fromRow(data)
    if (!saved?.meetingId) throw new Error('The agenda was not returned after saving. Please reload to verify it.')
    return saved
  })
  agendaWrites.set(meetingId, pending)
  const cleanUp = () => { if (agendaWrites.get(meetingId) === pending) agendaWrites.delete(meetingId) }
  pending.then(cleanUp, cleanUp)
  return pending
}

export async function saveRoleAgendaDetails(meetingId, roleId, draft) {
  const request = roleId === 'saa'
    ? supabase.rpc('save_saa_agenda_details', {
      p_meeting_id: meetingId, p_mode: draft.meetingMode,
      p_link: (draft.meetingLink || '').trim(), p_venue: (draft.venue || '').trim(),
    })
    : supabase.rpc('save_role_agenda_details', {
      p_meeting_id: meetingId, p_role: roleId,
      p_value: roleId === 'tmod' ? draft.theme : draft.wordOfDay,
      p_meaning: draft.meaning || '',
    })
  const { error } = await request
  if (error) throw error
}

const TAGL_LABELS = {
  ge: 'GE',
  timer: 'TIMER',
  'ah-counter': 'AH COUNTER',
  grammarian: 'GRAMMARIAN',
  listener: 'LISTENER',
}

// The club's real printed agendas list Timer/Ah Counter/Grammarian/
// Listener a second time as sub-lines under the TAGL row's own Segment
// text (not just in the Role Player column) — matching that exactly,
// title-case here vs. the Role Player column's all-caps abbreviations.
// GE isn't repeated as a sub-line since "General Evaluator" is already
// named in the segment title itself.
const TAGL_SEGMENT_SUBLABELS = {
  timer: 'Timer',
  'ah-counter': 'Ah Counter',
  grammarian: 'Grammarian',
  listener: 'Listener',
}

// Builds the agenda's row list from whatever roles actually exist on
// this meeting (meeting.roles, from Role Management's add/remove) —
// not a fixed template. A role not on the meeting (e.g. Table Topics
// removed entirely for a speech-marathon week) contributes no rows at
// all; a speaker/evaluator pair block is generated for every speaker-N
// that exists, so a meeting with 6 speakers gets 6 blocks and one with
// 2 gets 2. Preserves any header fields (theme/word of day/meaning/
// venue) already set by the VPE.
const openingAgendas = new Map()

export function openAgendaDraft(meeting) {
  if (openingAgendas.has(meeting.id)) return openingAgendas.get(meeting.id)
  const pending = (async () => {
    const agenda = await getAgenda(meeting.id)
    if (!meeting.cancelled && (meeting.hoursUntilMeeting ?? 0) >= 0 &&
        !agenda?.overallStartTime && !agenda?.items.length) {
      return generateAgenda(meeting.id, agenda)
    }
    return agenda ? syncAgendaWithRoleBoard(meeting.id, agenda, { meeting }) : null
  })().finally(() => openingAgendas.delete(meeting.id))
  openingAgendas.set(meeting.id, pending)
  return pending
}

export async function generateAgenda(meetingId, existingAgenda, { reset = false } = {}) {
  const meeting = await getMeeting(meetingId)
  const configurations = await getClubConfigurations()
  const durations = agendaDurations(configurations.agendaDurations)
  const guestNames = new Map((await getMeetingGuestRoleNames(meetingId)).map((guest)=>[guest.role_id, `${guest.designation} ${guest.name}`]))
  const has = (roleId) => roleId in meeting.roles
  const named = (roleId) => {
    const takenBy = meeting.roles[roleId]?.takenBy
    if(takenBy==='TBD' && !meeting.roles[roleId]?.takenByEmail)return 'TBD'
    return takenBy ? guestNames.get(roleId) ?? `TM ${shortenName(takenBy)}` : ''
  }
  const tmod = has('tmod') ? named('tmod') : ''

  const items = []
  const initialStart = existingAgenda?.overallStartTime
    ? timeToMinutes(existingAgenda.overallStartTime)
    : agendaStartMinutes(configurations.regularMeetingTime, durations.openingNetworking)
  let cursor = initialStart
  function addRow(segment, rolePlayer, name, durationMin, roleIds = []) {
    const startTime = minutesToTime(cursor)
    cursor += durationMin
    items.push({
      id: crypto.randomUUID(),
      startTime,
      endTime: minutesToTime(cursor),
      segment,
      rolePlayer,
      name,
      roleIds,
    })
  }
  function addSpeakerRows(n) {
    if (has('tmod')) {
      addRow(`Toastmaster of the Day + Evaluator ${n} Introduction`, 'TMOD', tmod, durations.evaluatorIntroduction, ['tmod'])
    }
    if (has(`evaluator-${n}`)) {
      addRow('Speech Guidelines', 'Evaluator', named(`evaluator-${n}`), durations.speechGuidelines, [`evaluator-${n}`])
    }
    if (has('tmod')) {
      addRow('Toastmaster of the Day + Speaker Introduction', 'TMOD', tmod, durations.speakerIntroduction, ['tmod'])
    }
    addRow('Speech Delivery', 'Speaker', named(`speaker-${n}`), durations.speechDelivery, [`speaker-${n}`])
  }

  addRow('Networking', 'All', 'All', durations.openingNetworking)
  if (has('saa')) addRow('Sergeant At Arms Address', 'SAA', named('saa'), durations.saaAddress, ['saa'])
  if (has('po')) addRow('Presiding Officer Address', 'PO', named('po'), durations.presidingAddress, ['po'])
  if (has('tmod')) {
    addRow(
      'Toastmaster of the Day Address + General Evaluator Introduction',
      'TMOD',
      tmod,
      durations.tmodOpening,
      ['tmod'],
    )
  }

  const taglRoleIds = ['ge', 'timer', 'ah-counter', 'grammarian', 'listener'].filter(has)
  if (taglRoleIds.length > 0) {
    const taglSegment = [
      'General Evaluator + TAGL Team Introduction',
      ...taglRoleIds.filter((id) => id !== 'ge').map((id) => TAGL_SEGMENT_SUBLABELS[id]),
    ].join('\n')
    addRow(
      taglSegment,
      taglRoleIds.map((id) => TAGL_LABELS[id]).join('\n'),
      taglRoleIds.map(named).join('\n'),
      durations.taglIntroduction,
      taglRoleIds,
    )
  }

  const speakerNumbers = Object.keys(meeting.roles)
    .filter((id) => id.startsWith('speaker-'))
    .map((id) => id.slice('speaker-'.length))
    .sort((a, b) => Number(a) - Number(b))
  for (const n of speakerNumbers) addSpeakerRows(n)

  if (has('ttm')) {
    if (has('tmod')) addRow('Table Topic Master Introduction by TMOD', 'TMOD', tmod, durations.tableTopicsIntroduction, ['tmod'])
    addRow('Table Topics Session', 'TTM', named('ttm'), durations.tableTopics, ['ttm'])
  }
  if (has('tmod') && has('ge')) {
    addRow('Toastmaster Of The Day + GE Introduction', 'TMOD', tmod, durations.geIntroduction, ['tmod'])
  }
  if (has('ge')) addRow('General Evaluation Session', 'GE', named('ge'), durations.generalEvaluation, ['ge'])
  if (has('tmod')) addRow('Toastmaster of the Day', 'TMOD', tmod, durations.tmodClosing, ['tmod'])
  if (has('po')) addRow('Presiding Officer Address + Poll Session', 'PO', named('po'), durations.presidingClosing, ['po'])
  const overallStartTime = minutesToTime(initialStart)
  addRow('Networking', 'All', 'All', durations.closingNetworking)
  const overallEndTime = minutesToTime(cursor)

  const agenda = {
    meetingId,
    dateLabel: meeting.dateLabel,
    theme: existingAgenda?.theme ?? meeting.theme ?? '',
    wordOfDay: existingAgenda?.wordOfDay ?? '',
    meaning: existingAgenda?.meaning ?? '',
    venue: existingAgenda?.venue ?? configurations.venue ?? '',
    meetingMode: existingAgenda?.meetingMode ?? 'Offline',
    meetingLink: existingAgenda?.meetingLink ?? '',
    _original: existingAgenda?._original,
    others: existingAgenda?.others ?? '',
    overallStartTime,
    overallEndTime,
    items,
    updatedAt: new Date().toISOString(),
    sentAt: null,
    sentSnapshot: null,
  }
  if (!reset && !agenda._original) {
    // If a role created the first row while Generate was running, these
    // default values are not edits and must not overwrite its contribution.
    const { theme, wordOfDay, meaning, venue, meetingMode, meetingLink } = agenda
    agenda._original = { theme, wordOfDay, meaning, venue, meetingMode, meetingLink }
  }
  const saved = await persistAgenda(meetingId, agenda)
  logAction(`Agenda auto-generated from confirmed roles for ${meeting.dateLabel}`)
  return saved
}

// "+ Add Row" — appends exactly one blank, fully manual row (no
// roleIds, so it's never touched by the role-board sync below) to the
// end of the list. The VPE fills in every column themselves.
export async function addAgendaRow(meetingId, agenda) {
  const newRow = {
    id: crypto.randomUUID(),
    startTime: '',
    endTime: '',
    segment: '',
    rolePlayer: '',
    name: '',
    roleIds: [],
  }
  const next = { ...agenda, items: [...agenda.items, newRow], updatedAt: new Date().toISOString() }
  const saved = await persistAgenda(meetingId, next)
  logAction(`VPE added a row to the agenda for ${agenda.dateLabel}`)
  return saved
}

// Keeps role-mapped rows (TMOD/GE/TAGL/TTM/Speaker/Evaluator — anything
// with roleIds) showing the current role board, without needing a
// realtime subscription (this app has none anywhere): called on every
// page load of the Agenda Editor and the member Agenda view, so a
// Role Management override, auto-assign, or member self-select becomes
// visible the next time either page is opened. Legacy officer defaults
// are linked on load; deliberate manual name overrides stay untouched. Returns
// the possibly-updated agenda; persists only if something changed.
export async function syncAgendaWithRoleBoard(meetingId, agenda, { meeting: suppliedMeeting = null, readOnly = false } = {}) {
  if (!agenda?.items?.length) return agenda
  const meeting = suppliedMeeting ?? await getMeeting(meetingId)
  if (!meeting) return agenda
  const guestNames = new Map((await getMeetingGuestRoleNames(meetingId)).map((guest)=>[guest.role_id, `${guest.designation} ${guest.name}`]))
  const named = (roleId) => {
    const takenBy = meeting.roles[roleId]?.takenBy
    if(takenBy==='TBD' && !meeting.roles[roleId]?.takenByEmail)return 'TBD'
    return takenBy ? guestNames.get(roleId) ?? `TM ${shortenName(takenBy)}` : ''
  }
  const items = syncAgendaRoleItems(agenda.items, named)
  const changed = items.some((item, index) => item !== agenda.items[index])
  if (!changed) return agenda
  const next = { ...agenda, items, updatedAt: new Date().toISOString() }
  // Members can render fresh role names without needing officer write access.
  return !readOnly && hasExcomRole('VPE') ? persistAgenda(meetingId, next) : next
}

export async function removeAgendaRow(meetingId, agenda, itemId) {
  const removed = agenda.items.find((i) => i.id === itemId)
  const next = {
    ...agenda,
    items: agenda.items.filter((i) => i.id !== itemId),
    updatedAt: new Date().toISOString(),
  }
  const saved = await persistAgenda(meetingId, next)
  if (removed) logAction(`VPE removed "${removed.segment}" from the agenda for ${agenda.dateLabel}`)
  return saved
}

export async function sendAgendaToMembers(meetingId, agenda) {
  const synced = await syncAgendaWithRoleBoard(meetingId, agenda)
  const next = { ...synced, sentAt: new Date().toISOString(), sentSnapshot: synced.items }
  const saved = await persistAgenda(meetingId, next)
  logAction(`Agenda sent to members for ${agenda.dateLabel}`)
  return saved
}

// Describes what changed since the agenda was last sent, so both the editor
// and the member view can show the same "Agenda Updated" summary. Rows are
// compared by their own id (segment text can repeat, e.g. multiple "TMOD"
// rows), and added/removed rows are called out too since the row list
// itself can now change shape.
export function getAgendaChangeSummary(agenda) {
  if (!agenda?.sentAt || !agenda.sentSnapshot) return null
  const changes = []
  for (const item of agenda.items) {
    const before = agenda.sentSnapshot.find((s) => s.id === item.id)
    if (!before) {
      changes.push(`${item.segment} added`)
      continue
    }
    if (before.name !== item.name) {
      changes.push(
        `${item.segment} changed from ${before.name || 'Unassigned'} to ${item.name || 'Unassigned'}`,
      )
    } else if (before.startTime !== item.startTime || before.endTime !== item.endTime) {
      changes.push(`${item.segment} time updated`)
    }
  }
  const removedCount = agenda.sentSnapshot.filter(
    (s) => !agenda.items.some((i) => i.id === s.id),
  ).length
  if (removedCount > 0) changes.push(`${removedCount} row${removedCount > 1 ? 's' : ''} removed`)
  return changes.length > 0 ? changes.join('; ') : null
}
