import test from 'node:test'
import assert from 'node:assert/strict'
import { agendaRolloverTime, defaultAgendaMeeting, nextCalendarMeeting, hasMeetingLink, hasVenue, isMeetingLink, prepareAgendaForPrint, sortAgendaMeetings } from '../src/lib/agendaDetails.js'

test('agenda dates stay ascending and a meeting without an agenda remains current on its club date', () => {
  const meetings = [
    { id: 4, date: '2026-12-18' }, { id: 2, date: '2026-12-11' },
    { id: 3, date: '2026-12-12', cancelled: true }, { id: 1, date: '2026-12-01' },
    { id: 5, date: '2027-01-01' },
  ]
  assert.deepEqual(sortAgendaMeetings(meetings).map((m) => m.id), [1, 2, 3, 4, 5])
  assert.equal(defaultAgendaMeeting(meetings, new Date('2026-12-11T09:00:00Z')).id, 2)
  assert.deepEqual(meetings.map((m) => m.id), [4, 2, 3, 1, 5])
})

test('date default handles year boundaries and no upcoming meetings', () => {
  const meetings = [{ id: 1, date: '2026-12-31' }, { id: 2, date: '2027-01-01' }]
  assert.equal(defaultAgendaMeeting(meetings, new Date('2026-12-31T23:59:00Z')).id, 1)
  assert.equal(defaultAgendaMeeting(meetings, new Date('2027-01-02T00:00:00Z')).id, 2)
  assert.equal(defaultAgendaMeeting([], new Date()), undefined)
})

test('the 17 December meeting remains the default until one hour after the saved end in the club timezone', () => {
  const current = { id: 38, date: '2026-12-17', time: '5:00 PM', timezone: 'Asia/Kolkata' }
  const later = { ...current, id: 39, date: '2026-12-24' }
  current.agendaRolloverAt = agendaRolloverTime(current, { overallStartTime: '4:45 PM', overallEndTime: '7:19 PM' })
  const meetings = [later, current]
  assert.equal(defaultAgendaMeeting(meetings, new Date('2026-12-17T03:30:00Z')).id, 38)
  assert.equal(defaultAgendaMeeting(meetings, new Date('2026-12-17T14:48:59Z')).id, 38)
  assert.equal(defaultAgendaMeeting(meetings, new Date('2026-12-17T14:49:00Z')).id, 39)
  assert.equal(defaultAgendaMeeting([{ ...current, cancelled: true }, later], new Date('2026-12-17T03:30:00Z')).id, 39)
  assert.equal(nextCalendarMeeting([current], new Date('2026-12-17T14:49:00Z')), undefined)
})

test('overnight agendas retain the meeting across midnight, including early networking', () => {
  const meeting = { id: 8, date: '2026-12-17', time: '11:00 PM', timezone: 'Asia/Dubai' }
  meeting.agendaRolloverAt = agendaRolloverTime(meeting, { overallStartTime: '10:45 PM', overallEndTime: '00:30' })
  const later = { ...meeting, id: 9, date: '2026-12-18', agendaRolloverAt: null }
  assert.equal(defaultAgendaMeeting([meeting, later], new Date('2026-12-17T21:29:59Z')).id, 8)
  assert.equal(defaultAgendaMeeting([meeting, later], new Date('2026-12-17T21:30:00Z')).id, 9)
  assert.equal(agendaRolloverTime({ ...later, time: '12:00 AM' }, {
    overallStartTime: '11:45 PM', items: [{ endTime: '1:00 AM' }],
  }), Date.parse('2026-12-17T22:00:00Z'))
})

test('mode fields show the correct logistics and reject unsafe links', () => {
  assert.equal(hasVenue('Online'), false)
  assert.equal(hasMeetingLink('Online'), true)
  assert.equal(hasVenue('Offline'), true)
  assert.equal(hasMeetingLink('Offline'), false)
  assert.equal(hasVenue('Hybrid'), true)
  assert.equal(hasMeetingLink('Hybrid'), true)
  assert.equal(isMeetingLink('https://meet.google.com/abc-defg-hij'), true)
  for (const value of ['', 'not a link', 'javascript:alert(1)', 'data:text/html,test']) {
    assert.equal(isMeetingLink(value), false)
  }
})

test('printing includes newly saved logistics and keeps pending VPE edits', () => {
  const original = { theme: 'Growth', wordOfDay: 'Resolve', venue: '', meetingMode: 'Offline', meetingLink: '' }
  const draft = { ...original, _original: original, meetingId: 38, theme: 'Teamwork' }
  const latest = { ...original, meetingId: 38, theme: 'New Theme', meetingMode: 'Hybrid',
    meetingLink: ' https://example.org/join ', venue: 'Room 101' }
  const print = prepareAgendaForPrint(draft, latest)
  assert.equal(print.theme, 'Teamwork')
  assert.equal(print.meetingMode, 'Hybrid')
  assert.equal(print.meetingLink, 'https://example.org/join')
  assert.equal(print.venue, 'Room 101')
  assert.throws(() => prepareAgendaForPrint(draft, { ...latest, meetingLink: '' }), /valid meeting link/)
  assert.throws(() => prepareAgendaForPrint(draft, { ...latest, meetingId: 39 }), /latest agenda/)
  assert.equal(prepareAgendaForPrint(draft, { ...latest, meetingMode: 'Offline', meetingLink: '' }).venue, 'Room 101')
})
