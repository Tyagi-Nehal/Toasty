import { useInvitation } from '../lib/InvitationContext.jsx'
import { Link } from 'react-router-dom'
import { Check, CheckCircle2, X } from 'lucide-react'
import RoleAgendaDetails from './RoleAgendaDetails.jsx'
import { getMeetingRoleEntries, VPE_ONLY_ROLE_IDS } from '../lib/mockRolesStore.js'

export default function UpcomingMeetingCard({ meeting, membership, onAccept, onDecline }) {
  const invitation=useInvitation()
  const myRoles = getMeetingRoleEntries(meeting.roles).filter((role) => meeting.myRoleIds?.includes(role.id))
  const inactive = membership?.isActive !== true
  return (
    <article className="rounded-2xl border border-accent/25 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-bold text-ink">{meeting.label}</h3>
          <p className="mt-1 text-sm text-ink/60">{meeting.dateLabel}{meeting.time ? `, ${meeting.time}` : ''}</p>
        </div>
        {meeting.finalized && <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">Roles finalized</span>}
      </div>
      {myRoles.length === 0 ? (
        <div className="mt-4 rounded-xl bg-cream p-4">
          <p className="text-sm text-ink/60">
            {invitation ? 'The VPE assigns guest roles for this meeting.' : meeting.finalized ? 'Roles are finalized. Contact the VPE for changes.'
              : inactive ? 'View the available roles. Active membership is required to book.'
                : 'Choose a role for this meeting.'}
          </p>
          <Link to={invitation ? invitation.path(meeting.id,'roles') : `/roles?meeting=${meeting.id}`} className="mt-3 inline-block rounded-full bg-primary px-4 py-2 text-sm font-semibold text-cream">
            {meeting.finalized || inactive ? 'View roles' : 'Book a slot'}
          </Link>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {myRoles.map((role) => {
            const entry = meeting.roles[role.id]
            const vpeOnly = Boolean(invitation) || VPE_ONLY_ROLE_IDS.includes(role.id)
            return (
              <div key={role.id} className="rounded-xl bg-cream p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs text-ink/50">My role</p>
                    <p className="font-semibold text-ink">{role.name}</p>
                    {entry.status === 'auto' && <p className="mt-1 text-xs font-medium text-primary">
                      {vpeOnly || entry.isOverride ? 'Assigned by the VPE' : entry.acceptedAt ? 'Auto-assigned · Confirmed' : 'Auto-assigned · Awaiting your response'}
                    </p>}
                  </div>
                  {!vpeOnly && entry.status === 'auto' && !entry.acceptedAt && (
                    <button type="button" disabled={inactive} onClick={() => onAccept(meeting.id, role.id)}
                      className="flex items-center gap-1 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-cream disabled:opacity-40">
                      <Check size={14} /> Accept
                    </button>
                  )}
                  {!vpeOnly && entry.acceptedAt && <span className="flex items-center gap-1 text-xs font-semibold text-primary"><CheckCircle2 size={14} />Confirmed</span>}
                  {!vpeOnly && <button type="button" disabled={inactive || meeting.finalized} onClick={() => onDecline(meeting, role.id)}
                    title={meeting.finalized ? 'Ask the VPE to unlock this meeting' : undefined}
                    className="flex items-center gap-1 rounded-full border border-accent/50 px-4 py-2 text-sm font-semibold text-ink/70 disabled:opacity-40">
                    <X size={14} /> Decline
                  </button>}
                </div>
                <RoleAgendaDetails key={`${meeting.id}-${role.id}`} meeting={meeting} roleId={role.id} />
              </div>
            )
          })}
        </div>
      )}
      <Link to={invitation ? invitation.path(meeting.id,'agenda') : `/agenda?meeting=${meeting.id}`} className="mt-4 inline-block text-sm font-semibold text-primary">View agenda →</Link>
    </article>
  )
}
