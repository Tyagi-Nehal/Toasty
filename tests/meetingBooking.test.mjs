import test from 'node:test'
import assert from 'node:assert/strict'
import { getUpcomingBookingMeetings, isBookingMeetingCount } from '../src/lib/meetingBooking.js'

const now = new Date('2026-12-11T10:00:00Z')
const meetings = [
  { id: 5, date: '2027-01-01' }, { id: 3, date: '2026-12-18', cancelled: true },
  { id: 1, date: '2026-12-10' }, { id: 4, date: '2026-12-25' },
  { id: 2, date: '2026-12-11', finalized: true }, { id: 6, date: null },
]

test('club count controls the rolling, sorted window without counting cancelled or undated meetings', () => {
  assert.deepEqual(getUpcomingBookingMeetings(meetings, 1, now).map((m) => m.id), [2])
  assert.deepEqual(getUpcomingBookingMeetings(meetings, 2, now).map((m) => m.id), [2, 4])
  assert.deepEqual(getUpcomingBookingMeetings(meetings, 3, now).map((m) => m.id), [2, 4, 5])
  assert.deepEqual(getUpcomingBookingMeetings(meetings, 50, now).map((m) => m.id), [2, 4, 5])
  assert.deepEqual(meetings.map((m) => m.id), [5, 3, 1, 4, 2, 6])
})

test('window advances after today and across years, and returns no past meetings', () => {
  assert.deepEqual(getUpcomingBookingMeetings(meetings, 2, new Date('2026-12-12T00:00:00Z')).map((m) => m.id), [4, 5])
  assert.deepEqual(getUpcomingBookingMeetings(meetings, 2, new Date('2027-01-02T00:00:00Z')), [])
  assert.deepEqual(getUpcomingBookingMeetings([], 2, now), [])
})

test('invalid configurations fail closed', () => {
  for (const value of [0, -1, 1.5, NaN, Infinity, '2', 53, null]) {
    assert.equal(isBookingMeetingCount(value), false)
    assert.deepEqual(getUpcomingBookingMeetings(meetings, value, now), [])
  }
  assert.equal(isBookingMeetingCount(1), true)
  assert.equal(isBookingMeetingCount(52), true)
})
