import ExplainedButton from './ExplainedButton.jsx'
import { useInvitation } from '../lib/InvitationContext.jsx'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import { getMeetingRoleEntries, VPE_ONLY_ROLE_IDS } from '../lib/mockRolesStore.js'

export default function UpcomingMeetingCard({ meeting, membership, onBackOut }) {
  const invitation=useInvitation()
  const myRoles = getMeetingRoleEntries(meeting.roles).filter((role) => meeting.myRoleIds?.includes(role.id))
  const inactive = membership?.isActive !== true
  const rolesPreview = { meetingId: meeting.id, roleIds: myRoles.map(({ id }) => id), finalized: meeting.finalized, inactive,
    assignedRoleIds: Object.entries(meeting.roles).filter(([, role]) => ['taken', 'auto'].includes(role.status)).map(([id]) => id) }
  const rolesPath = invitation ? invitation.path(meeting.id, 'roles') : `/roles?meeting=${meeting.id}`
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
          <Link to={rolesPath} state={{ rolesPreview }} className="mt-3 inline-block rounded-full bg-primary px-4 py-2 text-sm font-semibold text-cream">
            {invitation || meeting.finalized || inactive ? 'View roles' : 'Book a slot'}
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
                      {vpeOnly || entry.isOverride ? 'Assigned by the VPE' : 'Auto-assigned'}
                    </p>}
                  </div>
                  {!vpeOnly && <ExplainedButton
                    reason={meeting.finalized ? 'Roles are finalized. Ask the VPE to unlock this meeting.'
                      : inactive ? 'Renew your membership with the Treasurer to back out.' : ''}
                    onClick={() => onBackOut(meeting, role.id)}
                    className="flex items-center gap-1.5 rounded-full bg-red-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-40">
                    <X size={14} /> Back out
                  </ExplainedButton>}
                </div>
              </div>
            )
          })}
          <Link to={rolesPath} state={{ rolesPreview }} className="inline-block rounded-full bg-primary px-4 py-2 text-sm font-semibold text-cream">
            View my roles
          </Link>
        </div>
      )}
      <Link to={invitation ? invitation.path(meeting.id,'agenda') : `/agenda?meeting=${meeting.id}`} className="mt-4 inline-block text-sm font-semibold text-primary">View agenda →</Link>
    </article>
  )
}
