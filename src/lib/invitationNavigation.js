export function groupInvitationsByClub(invitations) {
  const clubs = new Map()
  for (const invitation of invitations) {
    if (!clubs.has(invitation.club_id)) clubs.set(invitation.club_id, { id: invitation.club_id, name: invitation.club_name, meetings: [] })
    clubs.get(invitation.club_id).meetings.push(invitation)
  }
  return [...clubs.values()].sort((a,b)=>a.name.localeCompare(b.name)).map((club)=>({ ...club,
    meetings: [...club.meetings].sort((a,b)=>(a.meeting_date || '9999').localeCompare(b.meeting_date || '9999') || a.meeting_id-b.meeting_id),
  }))
}
export function invitedMeetingPath(meetingId, view = 'dashboard') {
  return `/invited-meetings/${meetingId}${view === 'dashboard' ? '' : `/${view}`}`
}
