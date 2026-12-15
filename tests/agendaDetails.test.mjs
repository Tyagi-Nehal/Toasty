import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultAgendaMeeting, hasMeetingLink, hasVenue, isMeetingLink, prepareAgendaForPrint, sortAgendaMeetings } from '../src/lib/agendaDetails.js'

test('agenda dates stay ascending while the next future non-cancelled meeting is the default', () => {
  const meetings = [
    { id: 4, date: '2026-12-18' }, { id: 2, date: '2026-12-11' },
    { id: 3, date: '2026-12-12', cancelled: true }, { id: 1, date: '2026-12-01' },
    { id: 5, date: '2027-01-01' },
  ]
  assert.deepEqual(sortAgendaMeetings(meetings).map((m) => m.id), [1, 2, 3, 4, 5])
  assert.equal(defaultAgendaMeeting(meetings, new Date(2026, 11, 11, 9)).id, 4)
  assert.deepEqual(meetings.map((m) => m.id), [4, 2, 3, 1, 5])
})

test('date default handles year boundaries and no upcoming meetings', () => {
  const meetings = [{ id: 1, date: '2026-12-31' }, { id: 2, date: '2027-01-01' }]
  assert.equal(defaultAgendaMeeting(meetings, new Date(2026, 11, 31, 23, 59)).id, 2)
  assert.equal(defaultAgendaMeeting(meetings, new Date(2027, 0, 2)).id, 2)
  assert.equal(defaultAgendaMeeting([], new Date()), undefined)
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
