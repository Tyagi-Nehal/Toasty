export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function clockMinutes(value) {
  const time = String(value ?? '').trim()
  const twelve = time.match(/^(0?[1-9]|1[0-2]):([0-5]\d)\s*(AM|PM)$/i)
  if (twelve) return (Number(twelve[1]) % 12 + (twelve[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(twelve[2])
  const twentyFour = time.match(/^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/)
  return twentyFour ? Number(twentyFour[1]) * 60 + Number(twentyFour[2]) : null
}

export function clockInput(value) {
  const minutes = clockMinutes(value)
  return minutes === null ? '' : `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

export function agendaStartMinutes(regularMeetingTime, networkingMinutes = 15) {
  const minutes = clockMinutes(regularMeetingTime)
  if (minutes === null) throw new Error('Set a valid regular meeting time in Club Configurations before generating the agenda.')
  return minutes - networkingMinutes
}

export function clubDate(timeZone = 'UTC', now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const part = (type) => parts.find((value) => value.type === type).value
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function clubDayEnd(date, timeZone) {
  return clubTime(date, timeZone, 23 * 60 + 59, 59)
}

// Convert a club-local wall clock to an instant using its actual UTC offset.
// Minutes outside the given day carry into the adjoining calendar date.
export function clubTime(date, timeZone, minutes, seconds = 0) {
  const [year, month, day] = date.split('-').map(Number)
  const wall = Date.UTC(year, month - 1, day, 0, minutes, seconds)
  let instant = wall
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  })
  for (let i = 0; i < 4; i += 1) {
    const parts = formatter.formatToParts(new Date(instant))
    const part = (type) => Number(parts.find((value) => value.type === type).value)
    const local = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'))
    const correction = wall - local
    instant += correction
    if (correction === 0) break
  }
  return new Date(instant)
}

export function isTimeZone(value) {
  try { new Intl.DateTimeFormat('en', { timeZone: value }).format(); return Boolean(value) } catch { return false }
}

export function timeZoneOptions(selected) {
  const available = Intl.supportedValuesOf?.('timeZone') ?? ['Asia/Kolkata', 'Asia/Dubai', 'Europe/London', 'America/New_York']
  return [...new Set(['UTC', ...available, ...(selected ? [selected] : [])])].sort()
}
