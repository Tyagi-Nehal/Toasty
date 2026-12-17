import SaveButton from '../components/SaveButton.jsx'
import LoadingSkeleton from '../components/LoadingSkeleton.jsx'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import MemberLayout from '../components/MemberLayout.jsx'
import { getClubConfigurations, saveClubConfigurations } from '../lib/clubConfigurations.js'
import { isBookingMeetingCount } from '../lib/meetingBooking.js'
import { WEEKDAYS } from '../lib/clubSchedule.js'
import { isSpeakerCount } from '../data/roleCatalog.js'

export default function ClubConfigurationsPage() {
  const [count, setCount] = useState('')
  const [speakers, setSpeakers] = useState('')
  const [day, setDay] = useState('')
  const [time, setTime] = useState('')
  const [timezone, setTimezone] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [savedSettings, setSavedSettings] = useState(null)
  const saved = savedSettings?.bookingMeetingCount === Number(count) && savedSettings?.defaultSpeakerCount === Number(speakers)
    && savedSettings?.regularMeetingDay === day && savedSettings?.regularMeetingTime === time

  useEffect(() => {
    let cancelled = false
    getClubConfigurations().then((settings) => {
      if (!cancelled) {
        setSavedSettings(settings)
        setCount(String(settings.bookingMeetingCount))
        setSpeakers(String(settings.defaultSpeakerCount))
        setDay(settings.regularMeetingDay)
        setTime(settings.regularMeetingTime)
        setTimezone(settings.timezone)
      }
    }).catch((err) => { if (!cancelled) setError(err.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  async function save(event) {
    event.preventDefault()
    if (saved || saving) return
    if (!isBookingMeetingCount(Number(count))) {
      setError('Enter a whole number between 1 and 52 upcoming meetings.')
      return
    }
    if (!isSpeakerCount(Number(speakers))) {
      setError('Choose a positive whole number of speakers.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const settings = await saveClubConfigurations({ bookingMeetingCount: Number(count), regularMeetingDay: day, regularMeetingTime: time, defaultSpeakerCount: Number(speakers) })
      setCount(String(settings.bookingMeetingCount))
      setSpeakers(String(settings.defaultSpeakerCount))
      setDay(settings.regularMeetingDay)
      setTime(settings.regularMeetingTime)
      setSavedSettings(settings)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <MemberLayout>
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
        <h1 className="mt-4 text-2xl font-extrabold text-ink sm:text-3xl">Club Configurations</h1>
        <p className="mt-1 text-sm text-ink/60">Manage how members plan and book meetings in your club.</p>
        <section className="mt-6 rounded-3xl border border-accent/30 bg-white p-6">
          <h2 className="text-lg font-bold text-ink">Agenda defaults</h2>
          <p className="mt-2 text-sm text-ink/60">Set the default time for each segment when generating an agenda.</p>
          <Link to="/club-configurations/agenda-defaults" className="mt-4 inline-block rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-cream">Change agenda defaults</Link>
        </section>
        {loading ? <LoadingSkeleton compact spacing="mt-6" label="Loading configurations">
          <div className="rounded-3xl border border-accent/30 bg-white p-6">
            {[0, 1].map((group) => <div key={group} className={group ? 'mt-7' : ''}>
              <div className="skeleton-shimmer h-7 w-36 rounded" />
              <div className="skeleton-shimmer mt-4 h-5 w-56 max-w-full rounded" />
              <div className="skeleton-shimmer mt-2 h-[38px] w-full max-w-xs rounded-lg" />
              <div className="skeleton-shimmer mt-3 h-5 w-4/5 rounded" />
              <div className="skeleton-shimmer mt-2 h-4 w-2/3 rounded" />
            </div>)}
            <div className="skeleton-shimmer mt-7 h-7 w-44 rounded" />
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {[0, 1].map((field) => <div key={field} className="space-y-2"><div className="skeleton-shimmer h-5 w-28 rounded" /><div className="skeleton-shimmer h-[38px] rounded-lg" /></div>)}
            </div>
            <div className="skeleton-shimmer mt-3 h-5 w-4/5 rounded" />
            <div className="skeleton-shimmer mt-2 h-4 w-2/3 rounded" />
            <div className="skeleton-shimmer mt-5 h-10 w-44 rounded-full" />
          </div>
        </LoadingSkeleton> : (
          <form onSubmit={save} className="mt-6 rounded-3xl border border-accent/30 bg-white p-6">
            <h2 className="text-lg font-bold text-ink">Meeting bookings</h2>
            <label htmlFor="booking-meeting-count" className="mt-4 block text-sm font-medium text-ink">Upcoming meetings open for booking</label>
            <input id="booking-meeting-count" type="number" min="1" max="52" step="1" required
              value={count} disabled={saving} aria-describedby="booking-window-description"
              onChange={(event) => { setCount(event.target.value) }}
              className="mt-2 w-full max-w-xs rounded-lg border border-accent/30 bg-cream px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none disabled:opacity-60" />
            <p id="booking-window-description" className="mt-3 text-sm text-ink/60">
              Keep the next {isBookingMeetingCount(Number(count)) ? count : 'selected number of'} meetings open for role bookings (1–52).
              Weekly meetings are created automatically as the window advances. Cancelled dates are skipped.
            </p>
            <p className="mt-2 text-xs text-ink/50">Reducing this number keeps existing role assignments. Finalized meetings stay locked for new bookings.</p>
            <h2 className="mt-7 text-lg font-bold text-ink">Meeting roles</h2>
            <label htmlFor="default-speaker-count" className="mt-4 block text-sm font-medium text-ink">Default number of speakers</label>
            <input id="default-speaker-count" type="number" min="1" step="1" required value={speakers} disabled={saving} aria-describedby="speaker-count-description"
              onChange={(event) => { setSpeakers(event.target.value) }}
              className="mt-2 w-full max-w-xs rounded-lg border border-accent/30 bg-cream px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none disabled:opacity-60" />
            <p id="speaker-count-description" className="mt-3 text-sm text-ink/60">New meetings open only this many speaker slots, each with its own evaluator slot. Other meeting roles stay available.</p>
            <p className="mt-2 text-xs text-ink/50">Existing meetings and assignments are kept. Customize an existing meeting in Role Management.</p>
            <h2 className="mt-7 text-lg font-bold text-ink">Regular club schedule</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium text-ink" htmlFor="regular-meeting-day">Regular meeting day
                <select id="regular-meeting-day" required value={day} disabled={saving} onChange={(event) => { setDay(event.target.value) }}
                  className="mt-2 w-full rounded-lg border border-accent/30 bg-cream px-3 py-2 text-sm">
                  <option value="" disabled>Select a day</option>
                  {WEEKDAYS.map((weekday) => <option key={weekday}>{weekday}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium text-ink" htmlFor="regular-meeting-time">Regular meeting time
                <input id="regular-meeting-time" type="time" required value={time} disabled={saving} onChange={(event) => { setTime(event.target.value) }}
                  className="mt-2 w-full rounded-lg border border-accent/30 bg-cream px-3 py-2 text-sm" />
              </label>
            </div>
            <p className="mt-3 text-sm text-ink/60">Club timezone: {timezone?.replaceAll('_', ' ') || 'Not set'}. Opening networking precedes the regular meeting time; set its duration in Agenda Defaults.</p>
            <p className="mt-2 text-xs text-ink/50">Schedule changes apply to newly created meetings. Existing dates and bookings are kept; use Role Management to reschedule an existing meeting.</p>
            <SaveButton saving={saving} saved={saved} disabled={count === '' || speakers === ''}
              className="mt-5 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-cream disabled:opacity-40">
              Save configurations
            </SaveButton>
          </form>
        )}
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      </div>
    </MemberLayout>
  )
}
