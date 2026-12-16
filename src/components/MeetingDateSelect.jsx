import { useId } from 'react'
import { sortAgendaMeetings } from '../lib/agendaDetails.js'

export default function MeetingDateSelect({ meetings, value, onChange, disabled = false, loading = false }) {
  const id = useId()
  return <div className="mt-5 max-w-lg">
    <label htmlFor={id} className="text-sm font-medium text-ink">Meeting date</label>
    <div className="relative mt-2">
      <select id={id} value={value ?? ''} disabled={disabled || loading} onChange={(event) => onChange(Number(event.target.value))}
        className={`block w-full rounded-xl border border-accent/30 bg-white px-3 py-2.5 text-sm focus:border-primary focus:outline-none ${loading ? 'text-transparent' : 'text-ink disabled:opacity-50'}`}>
        {!meetings.length && <option value="">{loading ? 'Loading meeting dates' : 'No meetings available'}</option>}
        {sortAgendaMeetings(meetings).map((meeting) => <option key={meeting.id} value={meeting.id}>
          {meeting.date ? new Date(`${meeting.date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : meeting.dateLabel || 'Undated'} — {meeting.label}{meeting.cancelled ? ' · Cancelled' : ''}
        </option>)}
      </select>
      {loading && <span aria-hidden="true" className="skeleton-shimmer pointer-events-none absolute top-1/2 left-3 h-4 w-48 max-w-[calc(100%_-_3rem)] -translate-y-1/2 rounded" />}
    </div>
  </div>
}
