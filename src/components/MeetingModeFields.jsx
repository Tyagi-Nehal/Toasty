import { hasMeetingLink, hasVenue, MEETING_MODES } from '../lib/agendaDetails.js'

export default function MeetingModeFields({ value, onChange, disabled = false, prefix = 'meeting', overriddenFields = [] }) {
  const inputClass = 'mt-1 w-full rounded-lg border border-accent/30 bg-white px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none disabled:cursor-not-allowed disabled:opacity-60'
  const labelClass = 'text-xs font-medium text-ink/60'
  const mode = value.meetingMode || 'Offline'
  const overrideLabel = (field) => overriddenFields.includes(field) && (
    <span className="ml-2 font-semibold text-primary">Overridden by VPE</span>
  )
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <label htmlFor={`${prefix}-mode`} className={labelClass}>Mode{overrideLabel('meeting_mode')}</label>
        <select id={`${prefix}-mode`} value={mode} disabled={disabled}
          onChange={(e) => onChange('meetingMode', e.target.value)} className={inputClass}>
          {MEETING_MODES.map((option) => <option key={option}>{option}</option>)}
        </select>
      </div>
      {hasVenue(mode) && (
        <div>
          <label htmlFor={`${prefix}-venue`} className={labelClass}>Venue{overrideLabel('venue')}</label>
          <input id={`${prefix}-venue`} value={value.venue || ''} disabled={disabled} maxLength={500}
            onChange={(e) => onChange('venue', e.target.value)} placeholder="e.g. AB1 103" className={inputClass} />
        </div>
      )}
      {hasMeetingLink(mode) && (
        <div className="sm:col-span-2">
          <label htmlFor={`${prefix}-link`} className={labelClass}>Link{overrideLabel('meeting_link')}</label>
          <input id={`${prefix}-link`} type="url" value={value.meetingLink || ''} disabled={disabled} maxLength={2048}
            onChange={(e) => onChange('meetingLink', e.target.value)} placeholder="https://meet.google.com/…" className={inputClass} />
        </div>
      )}
    </div>
  )
}
