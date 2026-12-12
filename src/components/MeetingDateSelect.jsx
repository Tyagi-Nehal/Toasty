import { useId } from 'react'
import { sortAgendaMeetings } from '../lib/agendaDetails.js'

export default function MeetingDateSelect({ meetings, value, onChange, disabled = false }) {
  const id = useId()
  return <div className="mt-5 max-w-lg">
    <label htmlFor={id} className="text-sm font-medium text-ink">Meeting date</label>
    <select id={id} value={value ?? ''} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))}
      className="mt-2 w-full rounded-xl border border-accent/30 bg-white px-3 py-2.5 text-sm text-ink focus:border-primary focus:outline-none disabled:opacity-50">
      {!meetings.length && <option value="">No meetings available</option>}
      {sortAgendaMeetings(meetings).map((meeting) => <option key={meeting.id} value={meeting.id}>
        {meeting.date ? new Date(`${meeting.date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : meeting.dateLabel || 'Undated'} — {meeting.label}{meeting.cancelled ? ' · Cancelled' : ''}
      </option>)}
    </select>
  </div>
}
