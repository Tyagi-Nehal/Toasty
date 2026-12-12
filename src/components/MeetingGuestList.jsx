import { useState } from 'react'
import { saveMeetingGuest, revokeMeetingGuest } from '../lib/meetingGuests.js'

export default function MeetingGuestList({ meetingId, guests, onChanged }) {
  const [form, setForm] = useState({ designation: 'Guest', name: '', email: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  async function save(event) {
    event.preventDefault(); setSaving(true); setError('')
    try { await saveMeetingGuest(meetingId, form); await onChanged(); setForm({ designation: 'Guest', name: '', email: '' }) }
    catch (err) { setError(err.message) } finally { setSaving(false) }
  }
  async function revoke(id) {
    setSaving(true); setError('')
    try { await revokeMeetingGuest(id); await onChanged() }
    catch (err) { setError(err.message) } finally { setSaving(false) }
  }
  const input='mt-1 w-full rounded-lg border border-accent/30 bg-cream px-3 py-2 text-sm'
  return <section className="rounded-3xl border border-accent/30 bg-white p-6" aria-label="Meeting guest list">
    <h2 className="font-bold text-ink">Guest list</h2>
    <p className="mt-1 text-sm text-ink/60">Guests sign in with the email below to view this meeting’s roles and agenda. The VPE assigns their roles.</p>
    <form onSubmit={save} className="mt-4">
      <fieldset disabled={saving} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3">
        <label className="text-sm">Designation<select value={form.designation} onChange={(e)=>setForm({...form,designation:e.target.value})} className={input}>{['TM','DTM','Guest'].map((title)=><option key={title}>{title}</option>)}</select></label>
        <label className="text-sm">Name<input required maxLength={160} value={form.name} onChange={(e)=>setForm({...form,name:e.target.value})} className={input} /></label>
        <label className="col-span-2 text-sm">Email<input type="email" required value={form.email} onChange={(e)=>setForm({...form,email:e.target.value})} className={input} /></label>
      </fieldset>
      <button disabled={saving} className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-cream disabled:opacity-50">{saving?'Saving…':'Add / update guest'}</button>
    </form>
    {guests.length ? <ul className="mt-4 divide-y divide-accent/20">{guests.map((guest)=><li key={guest.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span>{guest.designation} {guest.name} · {guest.email}</span><button type="button" disabled={saving} onClick={()=>revoke(guest.id)} className="font-semibold text-red-700">Revoke invitation</button></li>)}</ul> : <p className="mt-4 text-sm text-ink/50">No guests invited to this meeting yet.</p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
  </section>
}
