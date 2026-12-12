import test from 'node:test'
import assert from 'node:assert/strict'
import { groupInvitationsByClub, invitedMeetingPath } from '../src/lib/invitationNavigation.js'

test('repeat invitations group once per club and preserve past/future meetings in date order',()=>{
 const invitations=[{club_id:'a',club_name:'Alpha',meeting_id:3,meeting_date:'2027-01-01'},
 {club_id:'b',club_name:'Beta',meeting_id:2,meeting_date:'2026-12-25'},
 {club_id:'a',club_name:'Alpha',meeting_id:1,meeting_date:'2026-01-01'}]
 const clubs=groupInvitationsByClub(invitations)
 assert.equal(clubs.length,2)
 assert.deepEqual(clubs[0].meetings.map((meeting)=>meeting.meeting_id),[1,3])
 assert.deepEqual(clubs[1].meetings.map((meeting)=>meeting.meeting_id),[2])
 assert.equal(invitedMeetingPath(3),'/invited-meetings/3')
 assert.equal(invitedMeetingPath(3,'roles'),'/invited-meetings/3/roles')
})
