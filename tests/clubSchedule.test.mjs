import test from 'node:test'
import assert from 'node:assert/strict'
import { agendaStartMinutes, clockInput, clockMinutes, clubDate, clubDayEnd, isTimeZone } from '../src/lib/clubSchedule.js'
import { getUpcomingBookingMeetings } from '../src/lib/meetingBooking.js'

test('networking starts exactly 15 minutes before each club’s regular meeting', () => {
  assert.equal(agendaStartMinutes('5:00 PM'), 16 * 60 + 45)
  assert.equal(agendaStartMinutes('17:00:00'), 16 * 60 + 45)
  assert.equal(agendaStartMinutes('9:00 AM'), 8 * 60 + 45)
  assert.equal(agendaStartMinutes('12:00 PM'), 11 * 60 + 45)
  assert.equal(agendaStartMinutes('00:05'), -10)
  assert.throws(() => agendaStartMinutes('not a time'))
})

test('registration and configuration time formats round-trip', () => {
  assert.equal(clockInput('6:00 PM'), '18:00')
  assert.equal(clockInput('12:00 AM'), '00:00')
  assert.equal(clockMinutes('12:00 PM'), 720)
  for (const value of ['25:00', '17:90', '', '13:00 PM']) assert.equal(clockMinutes(value), null)
})

test('booking dates follow the club timezone across midnight, years, and DST', () => {
  const now = new Date('2026-12-31T20:00:00Z')
  assert.equal(clubDate('Asia/Kolkata', now), '2027-01-01')
  assert.equal(clubDate('America/New_York', now), '2026-12-31')
  const meetings = [{ id: 1, date: '2026-12-31' }, { id: 2, date: '2027-01-01' }]
  assert.deepEqual(getUpcomingBookingMeetings(meetings, 1, now, 'Asia/Kolkata').map((m) => m.id), [2])
  assert.deepEqual(getUpcomingBookingMeetings(meetings, 1, now, 'America/New_York').map((m) => m.id), [1])
  assert.equal(clubDate('America/New_York', new Date('2026-03-08T07:30:00Z')), '2026-03-08')
  assert.equal(isTimeZone('America/New_York'), true)
  assert.equal(isTimeZone('Invalid/Timezone'), false)
})

test('past-meeting detection uses the club day end including DST', () => {
  assert.equal(clubDayEnd('2026-12-11', 'Asia/Kolkata').toISOString(), '2026-12-11T18:29:59.000Z')
  assert.equal(clubDayEnd('2026-03-08', 'America/New_York').toISOString(), '2026-03-09T03:59:59.000Z')
  assert.equal(clubDayEnd('2026-11-01', 'America/New_York').toISOString(), '2026-11-02T04:59:59.000Z')
})
