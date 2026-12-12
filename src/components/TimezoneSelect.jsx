import { timeZoneOptions } from '../lib/clubSchedule.js'

export default function TimezoneSelect({ id = 'timezone', value, onChange, disabled = false, className }) {
  return <select id={id} name="timezone" required value={value} onChange={onChange} disabled={disabled} className={className}>
    <option value="" disabled>Select the club’s timezone</option>
    {timeZoneOptions(value).map((zone) => <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}
  </select>
}
