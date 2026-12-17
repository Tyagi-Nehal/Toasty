import { useState } from 'react'
import SaveButton from './SaveButton.jsx'
import { saveMeetingGuest, revokeMeetingGuest } from '../lib/meetingGuests.js'

const emptyGuest = { designation: 'Guest', name: '', email: '' }

export default function MeetingGuestList({ meetingId, guests, onChanged }) {
  const [form, setForm] = useState(emptyGuest)
  const [saving, setSaving] = useState(false)
  const [revoking, setRevoking] = useState(false)
  const [error, setError] = useState('')
  const saved = guests.some((guest) => guest.email === form.email.trim().toLowerCase()
    && guest.name === form.name && guest.designation === form.designation)
  async function save(event) {
    event.preventDefault()
    if (saved || saving || revoking) return
    const submitted = { ...form, name: form.name.trim(), email: form.email.trim().toLowerCase() }
    setSaving(true); setError('')
    try { await saveMeetingGuest(meetingId, submitted); await onChanged(); setForm(submitted) }
    catch (err) { setError(err.message) } finally { setSaving(false) }
  }
  async function revoke(id) {
    setRevoking(true); setError('')
    try { await revokeMeetingGuest(id); await onChanged() }
    catch (err) { setError(err.message) } finally { setRevoking(false) }
  }
  const input='mt-1 w-full rounded-lg border border-accent/30 bg-cream px-3 py-2 text-sm'
  return <section className="rounded-3xl border border-accent/30 bg-white p-6" aria-label="Meeting guest list">
    <h2 className="font-bold text-ink">Guest list</h2>
    <p className="mt-1 text-sm text-ink/60">Guests sign in with the email below to view this meeting’s roles and agenda. The VPE assigns their roles.</p>
    <form onSubmit={save} className="mt-4">
      <fieldset disabled={saving || revoking} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3">
        <label className="text-sm">Designation<select value={form.designation} onChange={(e)=>setForm({...form,designation:e.target.value})} className={input}>{['TM','DTM','Guest'].map((title)=><option key={title}>{title}</option>)}</select></label>
        <label className="text-sm">Name<input required maxLength={160} value={form.name} onChange={(e)=>setForm({...form,name:e.target.value})} className={input} /></label>
        <label className="col-span-2 text-sm">Email<input type="email" required value={form.email} onChange={(e)=>setForm({...form,email:e.target.value})} className={input} /></label>
      </fieldset>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <SaveButton saving={saving} saved={saved} disabled={revoking} className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-cream disabled:opacity-50">Save guest</SaveButton>
        {saved && <button type="button" onClick={() => setForm(emptyGuest)} className="text-sm font-semibold text-primary">Add another guest</button>}
      </div>
    </form>
    {guests.length ? <ul className="mt-4 divide-y divide-accent/20">{guests.map((guest)=><li key={guest.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span>{guest.designation} {guest.name} · {guest.email}</span><div className="flex gap-3"><button type="button" disabled={saving || revoking} onClick={() => setForm({designation:guest.designation,name:guest.name,email:guest.email})} className="font-semibold text-primary">Edit</button><button type="button" disabled={saving || revoking} onClick={()=>revoke(guest.id)} className="font-semibold text-red-700">Revoke invitation</button></div></li>)}</ul> : <p className="mt-4 text-sm text-ink/50">No guests invited to this meeting yet.</p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
  </section>
}
