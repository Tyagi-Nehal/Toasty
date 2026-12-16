import LoadingSkeleton from '../components/LoadingSkeleton.jsx'
import { getMeetingGuests, roleAssignees } from '../lib/meetingGuests.js'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Clock, History, Lock, Megaphone, Plus, Printer, RotateCcw, Send, Sparkles, Trash2, X } from 'lucide-react'
import MemberLayout from '../components/MemberLayout.jsx'
import CancelledMeetingNotice from '../components/CancelledMeetingNotice.jsx'
import AgendaPrintView from '../components/AgendaPrintView.jsx'
import MeetingModeFields from '../components/MeetingModeFields.jsx'
import { defaultAgendaMeeting, prepareAgendaForPrint, sortAgendaMeetings } from '../lib/agendaDetails.js'
import { useAgendaDetailsUpdates } from '../lib/useAgendaDetailsUpdates.js'
import {
  addAgendaRow,
  generateAgenda,
  getAgenda,
  getAgendaChangeSummary,
  getAgendaHistory,
  mergeAgendaDetails,
  minutesToTime,
  persistAgenda,
  removeAgendaRow,
  rescheduleAgendaTimes,
  sendAgendaToMembers,
  shortenName,
  syncAgendaWithRoleBoard,
} from '../lib/mockAgendaStore.js'
import { getMeetings, renameMeeting } from '../lib/mockRolesStore.js'
import { getMembers } from '../lib/mockRosterStore.js'
import { getAccount } from '../lib/mockAuth.js'

const inputClass =
  'w-full rounded-lg border border-accent/30 bg-cream px-2.5 py-1.5 text-sm text-ink placeholder:text-ink/40 focus:border-primary focus:outline-none disabled:cursor-not-allowed disabled:opacity-60'
const headerInputClass =
  'mt-1 w-full rounded-lg border border-accent/30 bg-white px-3 py-2 text-sm text-ink placeholder:text-ink/40 focus:border-primary focus:outline-none disabled:cursor-not-allowed disabled:opacity-60'
const headerLabelClass = 'text-xs font-medium text-ink/50'
const OTHER_VALUE = '__other__'

// Every minute of the day — supports clubs with morning or evening meetings
// with room either side, and 1-minute steps because several real segments
// (e.g. "Toastmaster of the Day + Speaker Introduction") are genuinely
// only 1 minute long, so anything coarser (5/10-min steps) couldn't
// represent the club's actual schedule. A dropdown over a free-text field
// so a time can never be a partially-typed, invalid string — see
// timeToMinutes's export comment in mockAgendaStore.js for the bug that
// caused.
const TIME_OPTIONS = Array.from({ length: 24 * 60 }, (_, i) => minutesToTime(i))

function TimeSelect({ value, disabled, onChange, className }) {
  return (
    <select value={value} disabled={disabled} onChange={onChange} className={className}>
      {!value && <option value="">--:-- --</option>}
      {!TIME_OPTIONS.includes(value) && value && <option value={value}>{value}</option>}
      {TIME_OPTIONS.map((t) => (
        <option key={t} value={t}>
          {t}
        </option>
      ))}
    </select>
  )
}

function multilineRows(...values) {
  return Math.max(1, ...values.map((v) => (v || '').split('\n').length))
}

const TITLES = ['TM', 'DTM', 'Guest']

// Splits a stored line like "DTM Aurobindo" into { title, rest }. Falls
// back to 'TM' (the overwhelming common case) if no recognized title
// prefix is found — e.g. a line saved before this feature existed.
function parseLine(line) {
  for (const title of TITLES) {
    if (line === title) return { title, rest: '' }
    if (line.startsWith(`${title} `)) return { title, rest: line.slice(title.length + 1) }
  }
  return { title: 'TM', rest: line }
}

// A row's Name cell can hold several people (newline-separated, one per
// Role Player line) — e.g. several Table Topics speakers stacked in one
// row. Each line gets its own title (TM/DTM/Guest) + roster dropdown +
// the meeting guest list alongside the club roster instead of one free-text box,
// so a typo or different spelling can't silently fail to match anyone
// real. A roster member's name is always shortened (shortenName — first
// name + last initial, matching the club's real printed agendas); a
// manually-typed guest name is used exactly as typed, since a guest
// might not even have a last name to shorten (see the reference
// agenda's own "DTM Aurobindo"). The stored value is still the same
// newline-joined "TITLE Name" string every reader (AgendaPage.jsx, the
// sent snapshot, MOM auto-fill) already expects — only the editing UI
// changes.
function AgendaNameCell({ value, roster, disabled, onChange }) {
  const [rows, setRows] = useState(() => {
    const lines = value ? value.split('\n') : ['']
    return lines.map((line) => {
      if(line==='TBD')return {title:'TM',selected:'__tbd__',other:''}
      const { title, rest } = parseLine(line)
      const member = roster.find((m) => (m.isGuest ? m.name : shortenName(m.name)) === rest)
      if (member) return { title, selected: member.email, other: '' }
      return { title, selected: rest ? OTHER_VALUE : '', other: rest }
    })
  })

  function composeLine(row) {
    if(row.selected==='__tbd__')return 'TBD'
    if (row.selected === OTHER_VALUE) {
      return row.other.trim() ? `${row.title} ${row.other.trim()}` : ''
    }
    if (row.selected) {
      const member = roster.find((m) => m.email === row.selected)
      return member ? `${row.title} ${member.isGuest ? member.name : shortenName(member.name)}` : ''
    }
    return ''
  }

  function commit(nextRows) {
    setRows(nextRows)
    onChange(nextRows.map(composeLine).join('\n'))
  }

  function updateRow(i, patch) {
    commit(rows.map((row, idx) => (idx === i ? { ...row, ...patch } : row)))
  }

  function addLine() {
    commit([...rows, { title: 'TM', selected: '', other: '' }])
  }

  function removeLine(i) {
    const next = rows.filter((_, idx) => idx !== i)
    commit(next.length ? next : [{ title: 'TM', selected: '', other: '' }])
  }

  return (
    <div className="space-y-1.5">
      {rows.map((row, i) => (
        <div key={i} className="space-y-1">
          <div className="flex items-center gap-1">
            <select
              disabled={disabled || row.selected==='__tbd__'}
              value={row.title}
              onChange={(e) => updateRow(i, { title: e.target.value })}
              className="w-16 shrink-0 rounded-lg border border-accent/30 bg-cream px-1.5 py-1.5 text-sm text-ink focus:border-primary focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            >
              {TITLES.map((title) => (
                <option key={title} value={title}>
                  {title}
                </option>
              ))}
            </select>
            <select
              disabled={disabled}
              value={row.selected}
              onChange={(e) => { const selected=roster.find((person)=>person.email===e.target.value); updateRow(i, { selected:e.target.value, ...(selected?.isGuest ? {title:selected.designation} : {}) }) }}
              className={`${inputClass} min-w-[7rem] flex-1`}
            >
              <option value="">Unassigned</option>
              <option value="__tbd__">TBD (to be decided)</option>
              {roster.map((m) => (
                <option key={m.email} value={m.email}>
                  {m.isGuest ? `${m.designation} ${m.name} · Guest` : m.name}
                </option>
              ))}
              <option value={OTHER_VALUE} disabled hidden={row.selected !== OTHER_VALUE}>Saved name</option>
            </select>
            {rows.length > 1 && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => removeLine(i)}
                aria-label="Remove name"
                className="shrink-0 rounded p-1 text-ink/30 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <X size={12} />
              </button>
            )}
          </div>
          {row.selected === OTHER_VALUE && (
            <input
              type="text"
              autoFocus
              disabled={disabled}
              value={row.other}
              onChange={(e) => updateRow(i, { other: e.target.value })}
              placeholder="Guest name"
              className={inputClass}
            />
          )}
        </div>
      ))}
      <button
        type="button"
        disabled={disabled}
        onClick={addLine}
        className="text-xs font-semibold text-primary/70 transition hover:text-primary disabled:cursor-not-allowed disabled:opacity-40"
      >
        + Add name
      </button>
    </div>
  )
}

function timeAgo(isoString) {
  if (!isoString) return null
  const diffMs = Date.now() - new Date(isoString).getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min${mins > 1 ? 's' : ''} ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`
  const days = Math.floor(hours / 24)
  return `${days} day${days > 1 ? 's' : ''} ago`
}

export default function AgendaEditorPage() {
  const [meetings, setMeetings] = useState([])
  const [activeMeetingId, setActiveMeetingId] = useState(null)
  const [agenda, setAgenda] = useState(null)
  const [loadingAgenda, setLoadingAgenda] = useState(true)
  const [history, setHistory] = useState(() => getAgendaHistory())
  const [saving, setSaving] = useState(false)
  const [roster, setRoster] = useState([])
  const [guests, setGuests] = useState([])
  const [labelDraft, setLabelDraft] = useState('')
  const [savingLabel, setSavingLabel] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [printError, setPrintError] = useState('')
  const [printAgenda, setPrintAgenda] = useState(null)
  const [preparingPrint, setPreparingPrint] = useState(false)
  const saveTimerRef = useRef(null)
  const dirtyRef = useRef(false)

  function refreshMeetings() {
    return getMeetings().then(setMeetings)
  }

  useEffect(() => {
    getMeetings().then((fetched) => {
      setMeetings(fetched)
      const upcoming = defaultAgendaMeeting(fetched)
      setActiveMeetingId((prev) => prev ?? upcoming?.id ?? fetched[fetched.length - 1]?.id ?? null)
    })
    getMembers(getAccount()?.clubId).then(setRoster)
  }, [])

  useEffect(() => {
    let active=true
    setGuests([])
    if (activeMeetingId) getMeetingGuests(activeMeetingId).then((data)=>{if(active)setGuests(data)}).catch(()=>{})
    return ()=>{active=false}
  }, [activeMeetingId])

  // Meeting numbers are VPE-editable (a skipped/rescheduled meeting can
  // throw off the auto-assigned sequence) — reuses the same renameMeeting
  // the VPPR already has on Photo Memories, so there's one source of
  // truth for a meeting's label everywhere it's shown, not an
  // agenda-only copy that could drift from it.
  useEffect(() => {
    const m = meetings.find((mm) => mm.id === activeMeetingId)
    setLabelDraft(m?.label ?? '')
  }, [activeMeetingId, meetings])

  async function handleLabelBlur() {
    const current = meetings.find((m) => m.id === activeMeetingId)
    const trimmed = labelDraft.trim()
    if (!current || !trimmed || trimmed === current.label) {
      setLabelDraft(current?.label ?? '')
      return
    }
    setSavingLabel(true)
    try {
      await renameMeeting(current.id, trimmed)
      await refreshMeetings()
    } catch (err) {
      window.alert(err.message)
      setLabelDraft(current.label)
    }
    setSavingLabel(false)
  }

  useEffect(() => {
    if (!activeMeetingId) return
    let cancelled = false
    setAgenda(null)
    setLoadingAgenda(true)
    dirtyRef.current = false
    setSaveError('')
    setPrintError('')
    getAgenda(activeMeetingId).then(async (loaded) => {
      if (cancelled) return
      if (!loaded) {
        setAgenda(null)
        return
      }
      // Pull in any Role Management / self-select changes that happened
      // since this agenda was last opened.
      const synced = await syncAgendaWithRoleBoard(activeMeetingId, loaded)
      if (!cancelled) setAgenda(synced)
    }).catch((err) => { if (!cancelled) setSaveError(err.message) })
      .finally(() => { if (!cancelled) setLoadingAgenda(false) })
    return () => { cancelled = true }
  }, [activeMeetingId])

  useEffect(() => {
    const clearPrintAgenda = () => setPrintAgenda(null)
    window.addEventListener('afterprint', clearPrintAgenda)
    return () => window.removeEventListener('afterprint', clearPrintAgenda)
  }, [])

  useAgendaDetailsUpdates(activeMeetingId, (latest) => {
    if (dirtyRef.current || saving || latest.meetingId !== activeMeetingId) return
    setAgenda((current) => mergeAgendaDetails(current, latest))
  })

  function refresh(next) {
    dirtyRef.current = false
    setAgenda(next)
    setHistory(getAgendaHistory())
  }

  // Typing updates local state instantly; the write to Supabase is
  // debounced so a member on another device sees it shortly after the
  // VPE pauses, without a network round-trip on every keystroke. The
  // meetingId is captured here (not read inside the timeout) so a tab
  // switch mid-edit still saves to the meeting the edit was actually
  // made for.
  function scheduleSave(meetingId, nextAgenda) {
    dirtyRef.current = true
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(async () => {
      saveTimerRef.current = null
      setSaving(true)
      try {
        const saved = await persistAgenda(meetingId, nextAgenda)
        setAgenda((current) => {
          if (current !== nextAgenda) return current
          dirtyRef.current = false
          return saved
        })
        setSaveError('')
      } catch (err) {
        setSaveError(err.message || 'Could not save the agenda. Please try again.')
      } finally {
        setSaving(false)
      }
    }, 700)
  }

  // Every discrete action below (Generate, Reset, Add/Remove Row, Send)
  // does its own immediate write. Without this, a debounced autosave
  // scheduled by a keystroke just before the click could still be
  // pending and fire ~700ms later with its own stale closure of the
  // agenda from *before* the action ran — silently overwriting a just-
  // completed Send (reverting sentAt back to null) or a fresh
  // Generate/Reset with old data. This is exactly the bug behind Theme/
  // Word of the Day/Meaning appearing to "un-save" after a refresh.
  function cancelPendingSave() {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
  }

  async function handleGenerate() {
    cancelPendingSave()
    await runAgendaAction(() => generateAgenda(activeMeetingId, agenda))
  }

  async function runAgendaAction(action) {
    setSaving(true)
    try {
      refresh(await action())
      setSaveError('')
    } catch (err) {
      setSaveError(err.message || 'Could not save the agenda. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  async function handleMeetingChange(event) {
    const id = Number(event.target.value)
    if (dirtyRef.current && agenda) {
      cancelPendingSave()
      try {
        setSaving(true)
        await persistAgenda(activeMeetingId, agenda)
        dirtyRef.current = false
      } catch (err) {
        setSaveError(err.message)
        return
      } finally {
        setSaving(false)
      }
    }
    setActiveMeetingId(id)
  }

  // Unlike Auto-Generate (which preserves the Theme/Word of Day/Meaning/
  // Venue you've already typed, since it's meant to be safely re-clicked
  // to pull in role-board changes), Reset throws those away too and
  // rebuilds everything from scratch — passing no existing agenda is
  // what makes generateAgenda fall back to blank/default header values.
  async function handleReset() {
    if (!window.confirm('Reset this agenda to its default structure? Every edit you\'ve made — including Theme, Word of the Day, and Venue — will be lost.')) {
      return
    }
    cancelPendingSave()
    await runAgendaAction(() => generateAgenda(activeMeetingId, null, { reset: true }))
  }

  function handleHeaderChange(field, value) {
    setAgenda((prev) => {
      const next = { ...prev, [field]: value }
      scheduleSave(activeMeetingId, next)
      return next
    })
  }

  // Changing the overall Start Time shifts every row's start/end time by
  // the same amount, keeping each row's own duration — rescheduleAgendaTimes
  // only actually shifts once the typed value is a complete, valid time
  // (otherwise it's a no-op field update), so this is safe to call on
  // every keystroke rather than needing a separate onBlur.
  function handleStartTimeChange(value) {
    setAgenda((prev) => {
      const next = rescheduleAgendaTimes(prev, value)
      scheduleSave(activeMeetingId, next)
      return next
    })
  }

  function handleFieldChange(itemId, field, value) {
    setAgenda((prev) => {
      const next = {
        ...prev,
        items: prev.items.map((item) => (item.id === itemId ? { ...item, [field]: value } : item)),
      }
      scheduleSave(activeMeetingId, next)
      return next
    })
  }

  // A role-mapped row (roleIds non-empty) gets its Name re-synced from
  // the live role board on every load (syncAgendaWithRoleBoard, called
  // right after getAgenda above) — that's what lets a Role Management
  // change show up here without a manual re-generate. But it means a
  // manual pick from AgendaNameCell would otherwise get silently
  // reverted back to the role board's value the next time this page (or
  // meeting tab) is opened. Clearing roleIds here is what makes a
  // deliberate manual choice actually stick — the row stops being
  // auto-synced, same as a manually-added row already behaves.
  function handleNameChange(itemId, value) {
    setAgenda((prev) => {
      const next = {
        ...prev,
        items: prev.items.map((item) =>
          item.id === itemId ? { ...item, name: value, roleIds: [], manualNameOverride: true } : item,
        ),
      }
      scheduleSave(activeMeetingId, next)
      return next
    })
  }

  async function handleAddRow() {
    cancelPendingSave()
    await runAgendaAction(() => addAgendaRow(activeMeetingId, agenda))
  }

  async function handleRemoveRow(itemId) {
    cancelPendingSave()
    await runAgendaAction(() => removeAgendaRow(activeMeetingId, agenda, itemId))
  }

  async function handleSend() {
    cancelPendingSave()
    await runAgendaAction(() => sendAgendaToMembers(activeMeetingId, agenda))
  }

  const changeSummary = agenda ? getAgendaChangeSummary(agenda) : null
  const activeMeeting = meetings.find((m) => m.id === activeMeetingId)
  const isPast = (activeMeeting?.hoursUntilMeeting ?? 0) < 0

  const missingPrintFields = [!agenda?.theme?.trim() && 'Theme', !agenda?.wordOfDay?.trim() && 'Word of the Day'].filter(Boolean)
  const printDisabledReason = preparingPrint ? 'Preparing the PDF with the latest meeting details.'
    : loadingAgenda ? 'Wait for the agenda to load.'
      : saving ? 'Wait for the agenda to finish saving.'
      : !agenda ? 'Auto-generate an agenda before printing.'
        : missingPrintFields.length ? `Fill in ${missingPrintFields.join(' and ')} before printing.` : ''
  const generateDisabledReason = activeMeeting?.cancelled ? 'Reschedule the cancelled meeting before generating an agenda.'
    : isPast ? 'Agenda generation is available for upcoming meetings.' : ''

  const sendDisabledReason = activeMeeting?.cancelled ? 'Reschedule the cancelled meeting before sending an agenda.'
    : isPast ? 'Agendas can be sent for upcoming meetings.'
      : !agenda ? 'Auto-generate an agenda before sending.'
        : missingPrintFields.length ? `Fill in ${missingPrintFields.join(' and ')} before sending.` : ''
  const resetDisabledReason = generateDisabledReason || (!agenda ? 'Auto-generate an agenda before resetting it.' : '')

  const orderedMeetings = sortAgendaMeetings(meetings)

  async function handlePrint() {
    setPreparingPrint(true)
    setPrintError('')
    try {
      const saved = await getAgenda(activeMeetingId)
      const prepared = prepareAgendaForPrint(agenda, saved)
      // Commit the refreshed print layout before the browser snapshots it.
      flushSync(() => setPrintAgenda(prepared))
      window.print()
    } catch (err) {
      setPrintError(err.message || 'Could not prepare the agenda for printing.')
    } finally {
      setPreparingPrint(false)
    }
  }

  if (!activeMeeting) {
    return (
      <MemberLayout>
        <LoadingSkeleton />
      </MemberLayout>
    )
  }

  return (
    <MemberLayout>
      <div className="hidden print:block">
        <AgendaPrintView agenda={printAgenda?.meetingId === activeMeetingId ? printAgenda : agenda} meeting={activeMeeting} />
      </div>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">
              Agenda Editor
            </h1>
            <p className="mt-1 text-sm text-ink/60">
              Build and send the agenda for the selected meeting.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={Boolean(generateDisabledReason)}
              aria-describedby={generateDisabledReason ? 'generate-agenda-reason' : undefined}
              className="flex items-center gap-2 rounded-xl border border-primary px-4 py-2.5 text-sm font-semibold text-primary transition enabled:hover:bg-primary enabled:hover:text-cream disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Sparkles size={16} />
              Auto-Generate Agenda
            </button>
            <button
              type="button"
              onClick={handleReset}
              disabled={!agenda || Boolean(generateDisabledReason)}
              aria-describedby={!agenda || generateDisabledReason ? 'reset-agenda-reason' : undefined}
              className="flex items-center gap-2 rounded-xl border border-accent/40 px-4 py-2.5 text-sm font-semibold text-ink/60 transition enabled:hover:border-red-300 enabled:hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw size={16} />
              Reset
            </button>
            <button
              type="button"
              disabled={Boolean(sendDisabledReason)}
              onClick={handleSend}
              aria-describedby={sendDisabledReason ? 'send-agenda-reason' : undefined}
              className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-cream shadow-md shadow-primary/20 transition enabled:hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send size={16} />
              Send to Members
            </button>
            <button
              type="button"
              disabled={Boolean(printDisabledReason)}
              onClick={handlePrint}
              aria-describedby={printDisabledReason ? 'print-agenda-reason' : undefined}
              className="flex items-center gap-2 rounded-xl border border-accent/40 px-4 py-2.5 text-sm font-semibold text-ink/70 transition enabled:hover:border-primary enabled:hover:text-primary disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Printer size={16} />
              {preparingPrint ? 'Preparing PDF…' : 'Print to PDF'}
            </button>
          </div>
        </div>

        <div className="mt-2 min-h-5 text-sm text-ink/70" aria-live="polite">
          {generateDisabledReason && <p id="generate-agenda-reason">{generateDisabledReason}</p>}
          {resetDisabledReason && <span id="reset-agenda-reason" className="sr-only">{resetDisabledReason}</span>}
          {sendDisabledReason && <p id="send-agenda-reason">{sendDisabledReason}</p>}
          {printDisabledReason && <p id="print-agenda-reason">{printDisabledReason}</p>}
        </div>

        <div className="mt-6 max-w-md">
          <label htmlFor="agenda-meeting-date" className={headerLabelClass}>Meeting date</label>
          <select id="agenda-meeting-date" value={activeMeetingId} onChange={handleMeetingChange}
            disabled={saving || preparingPrint} className={headerInputClass}>
            {orderedMeetings.map((m) => (
              <option key={m.id} value={m.id}>
                {m.date ? new Date(`${m.date}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : 'Undated'} — {m.label}{m.cancelled ? ' · Cancelled' : ''}
              </option>
            ))}
          </select>
        </div>
        {saveError && <p role="alert" className="mt-3 text-sm text-red-700">{saveError}</p>}
        {printError && <p role="alert" className="mt-3 text-sm text-red-700">{printError}</p>}

        {activeMeeting.cancelled ? (
          <div className="mt-6">
            <CancelledMeetingNotice
              dateLabel={activeMeeting.dateLabel}
              reason={activeMeeting.cancelReason}
            />
          </div>
        ) : (
        <>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink/50">
          <span className="flex items-center gap-1.5">
            <Clock size={12} />
            Last auto-generated:{' '}
            {agenda?.updatedAt ? timeAgo(agenda.updatedAt) : 'never'}
          </span>
          <span className="flex items-center gap-1.5">
            <Send size={12} />
            Last sent to members:{' '}
            {agenda?.sentAt ? timeAgo(agenda.sentAt) : 'never'}
          </span>
          {saving && <span className="font-medium text-primary">Saving…</span>}
        </div>

        {isPast && (
          <div className="mt-4 flex items-start gap-3 rounded-2xl bg-cream p-4 text-sm text-ink/70">
            <Lock size={18} className="mt-0.5 shrink-0 text-ink/40" />
            <p>This meeting has already happened — the agenda is read-only.</p>
          </div>
        )}

        {changeSummary && (
          <div className="mt-4 flex items-start gap-3 rounded-2xl bg-accent/15 p-4 text-sm text-ink/70">
            <Megaphone size={18} className="mt-0.5 shrink-0 text-primary" />
            <p>
              <span className="font-semibold text-ink">
                Edited since last send
              </span>{' '}
              — {changeSummary}. Members will see this change and be
              re-notified once you send again.
            </p>
          </div>
        )}

        {loadingAgenda ? <LoadingSkeleton compact label="Loading agenda" /> : !agenda ? (
          <div className="mt-8 flex flex-col items-center gap-3 rounded-3xl border border-dashed border-accent/40 bg-white p-12 text-center">
            <Sparkles size={28} className="text-ink/30" />
            <p className="text-sm text-ink/60">
              No agenda generated yet for this meeting.
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            <div className="space-y-6">
              {/* Header info block, matching the club's printed agenda */}
              <div className="rounded-3xl border border-accent/30 bg-white p-6">
                <div className="flex flex-wrap items-start gap-2">
                  <div>
                    <input
                      type="text"
                      disabled={isPast}
                      value={labelDraft}
                      onChange={(e) => setLabelDraft(e.target.value)}
                      onBlur={handleLabelBlur}
                      className="w-32 rounded-lg border border-accent/30 bg-cream px-2 py-1 text-sm font-semibold text-ink focus:border-primary focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                    />
                    <h2 className="mt-1 text-sm font-semibold text-ink">{agenda.dateLabel}</h2>
                  </div>
                  {savingLabel && <span className="text-xs font-medium text-primary">Saving…</span>}
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={headerLabelClass}>Theme</label>
                    <input
                      type="text"
                      disabled={isPast}
                      value={agenda.theme}
                      onChange={(e) => handleHeaderChange('theme', e.target.value)}
                      placeholder="e.g. Lost and Found"
                      className={headerInputClass}
                    />
                  </div>
                  <div>
                    <label className={headerLabelClass}>Word Of The Day</label>
                    <input
                      type="text"
                      disabled={isPast}
                      value={agenda.wordOfDay}
                      onChange={(e) => handleHeaderChange('wordOfDay', e.target.value)}
                      placeholder="e.g. Motif"
                      className={headerInputClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={headerLabelClass}>Meaning</label>
                    <input
                      type="text"
                      disabled={isPast}
                      value={agenda.meaning}
                      onChange={(e) => handleHeaderChange('meaning', e.target.value)}
                      placeholder="What the word of the day means"
                      className={headerInputClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={headerLabelClass}>Others</label>
                    <input
                      type="text"
                      disabled={isPast}
                      value={agenda.others}
                      onChange={(e) => handleHeaderChange('others', e.target.value)}
                      placeholder="Anything outside the usual roles — a game, a special announcement, etc."
                      className={headerInputClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <p className="mb-3 text-xs text-ink/50">The assigned SAA sets meeting logistics. You can override them here.</p>
                    <MeetingModeFields prefix="agenda" value={agenda} onChange={handleHeaderChange} disabled={isPast} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={headerLabelClass}>Start Time</label>
                      <TimeSelect
                        disabled={isPast}
                        value={agenda.overallStartTime}
                        onChange={(e) => handleStartTimeChange(e.target.value)}
                        className={headerInputClass}
                      />
                    </div>
                    <div>
                      <label className={headerLabelClass}>End Time</label>
                      <TimeSelect
                        disabled={isPast}
                        value={agenda.overallEndTime}
                        onChange={(e) => handleHeaderChange('overallEndTime', e.target.value)}
                        className={headerInputClass}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Row table */}
              <div className="overflow-hidden rounded-3xl border border-accent/30 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-accent/20 bg-cream/60 text-xs uppercase tracking-wide text-ink/50">
                        <th className="px-3 py-2.5 font-semibold">Start Time</th>
                        <th className="px-3 py-2.5 font-semibold">End Time</th>
                        <th className="px-3 py-2.5 font-semibold">Segment</th>
                        <th className="px-3 py-2.5 font-semibold">Role Player</th>
                        <th className="px-3 py-2.5 font-semibold">Name</th>
                        <th className="px-3 py-2.5 font-semibold" />
                      </tr>
                    </thead>
                    <tbody>
                      {agenda.items.map((item) => {
                        const rows = multilineRows(item.segment, item.rolePlayer, item.name)
                        return (
                          <tr key={item.id} className="border-b border-accent/10 last:border-0">
                            <td className="px-3 py-2 align-top">
                              <TimeSelect
                                disabled={isPast}
                                value={item.startTime}
                                onChange={(e) =>
                                  handleFieldChange(item.id, 'startTime', e.target.value)
                                }
                                className={`${inputClass} w-24`}
                              />
                            </td>
                            <td className="px-3 py-2 align-top">
                              <TimeSelect
                                disabled={isPast}
                                value={item.endTime}
                                onChange={(e) =>
                                  handleFieldChange(item.id, 'endTime', e.target.value)
                                }
                                className={`${inputClass} w-24`}
                              />
                            </td>
                            <td className="px-3 py-2 align-top">
                              <textarea
                                rows={rows}
                                disabled={isPast}
                                value={item.segment}
                                onChange={(e) =>
                                  handleFieldChange(item.id, 'segment', e.target.value)
                                }
                                className={`${inputClass} w-40 resize-none whitespace-pre overflow-x-auto`}
                              />
                            </td>
                            <td className="px-3 py-2 align-top">
                              <textarea
                                rows={rows}
                                disabled={isPast}
                                value={item.rolePlayer}
                                onChange={(e) =>
                                  handleFieldChange(item.id, 'rolePlayer', e.target.value)
                                }
                                className={`${inputClass} w-20 resize-none whitespace-pre overflow-x-auto`}
                              />
                            </td>
                            <td className="w-64 px-3 py-2 align-top">
                              <AgendaNameCell
                                value={item.name}
                                roster={roleAssignees(roster, guests)}
                                disabled={isPast}
                                onChange={(value) => handleNameChange(item.id, value)}
                              />
                            </td>
                            <td className="px-2 py-2 align-top">
                              <button
                                type="button"
                                disabled={isPast}
                                onClick={() => handleRemoveRow(item.id)}
                                aria-label="Remove row"
                                className="rounded-lg p-1.5 text-ink/40 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="border-t border-accent/20 p-3">
                  <button
                    type="button"
                    onClick={handleAddRow}
                    disabled={isPast}
                    className="flex items-center gap-1.5 rounded-xl border border-dashed border-accent/50 px-4 py-2.5 text-sm font-semibold text-ink/60 transition hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus size={15} />
                    Add Row
                  </button>
                </div>
              </div>
            </div>

            {/* Edit history log */}
            <div className="rounded-3xl border border-accent/30 bg-white p-6">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <History size={16} className="text-primary" />
                Edit History
              </div>
              {history.length > 0 ? (
                <ul className="mt-4 space-y-4">
                  {history.map((entry) => (
                    <li key={entry.id} className="border-l-2 border-accent/30 pl-3">
                      <p className="text-sm leading-snug text-ink/80">{entry.message}</p>
                      <p className="mt-0.5 text-xs text-ink/40">{timeAgo(entry.time)}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-ink/50">No edits yet.</p>
              )}
            </div>
          </div>
        )}
        </>
        )}
      </div>
    </MemberLayout>
  )
}
