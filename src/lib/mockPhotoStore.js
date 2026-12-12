// Real VPPR photo uploads — replaces mockPhotoMemoriesStore.js's
// localStorage/base64 prototype. Backed by Supabase (supabase/schema.sql:
// club_page_photos, excom_profiles, meeting_photos) and the `club-photos`
// Storage bucket (src/lib/storage.js). Covers three distinct upload
// targets: the public Club Home page's photo sections, per-meeting
// photos/certificates (member-only, /photos), and ExCom member profile
// photos + bios (current and past).

import { supabase } from './supabaseClient.js'
import { uploadClubPhoto, deleteClubPhoto } from './storage.js'
import { formatFullDate } from './mockRolesStore.js'
import { scorePhotosSubmission } from './mockPointsStore.js'
import { getAccount } from './mockAuth.js'

const LOG_KEY = 'toasty_photo_upload_log'
const MAX_LOG_ENTRIES = 25

function logAction(message) {
  const entry = { id: crypto.randomUUID(), message, time: new Date().toISOString() }
  try {
    const raw = localStorage.getItem(LOG_KEY)
    const existing = raw ? JSON.parse(raw) : []
    localStorage.setItem(
      LOG_KEY,
      JSON.stringify([entry, ...existing].slice(0, MAX_LOG_ENTRIES)),
    )
  } catch {
    localStorage.setItem(LOG_KEY, JSON.stringify([entry]))
  }
}

export function getPhotoUploadLog() {
  try {
    const raw = localStorage.getItem(LOG_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

// ---- Club page photos (public Club Home page sections) ----

// clubId is optional — public pages that don't yet have real per-club
// routing (ExcomPage.jsx/PastExcomPage.jsx, see the Phase 3 plan item on
// dynamic ExCom pages) can still call this unfiltered, same behavior as
// before this pass. ClubHomePage.jsx (which DOES have a real :clubId
// route param) and every authenticated VPPR-editing call site should
// pass it.
export async function getClubPagePhotos(section, clubId) {
  let query = supabase.from('club_page_photos').select('*').order('uploaded_at', { ascending: false })
  if (section) query = query.eq('section', section)
  if (clubId) query = query.eq('club_id', clubId)
  const { data, error } = await query
  if (error) console.error('[mockPhotoStore] getClubPagePhotos failed:', error.message)
  return (data ?? []).map((r) => ({ id: r.id, section: r.section, url: r.url }))
}

export async function addClubPagePhoto(section, file, clubId) {
  const url = await uploadClubPhoto(file, `club-page/${section}`, clubId)
  const { error } = await supabase.from('club_page_photos').insert({ section, url, club_id: clubId })
  if (error) {
    console.error('[mockPhotoStore] addClubPagePhoto failed:', error.message)
    return
  }
  logAction(`VPPR added a photo to the "${section}" section of the club page`)
}

export async function removeClubPagePhoto(id, url) {
  const { error } = await supabase.from('club_page_photos').delete().eq('id', id)
  if (error) {
    console.error('[mockPhotoStore] removeClubPagePhoto failed:', error.message)
    return
  }
  await deleteClubPhoto(url)
  logAction('VPPR removed a photo from the club page')
}

// ---- "Our Story" / "Achievements" content blocks (photo + title + text) ----

async function getContentBlockRow(id) {
  const { data, error } = await supabase
    .from('club_content_blocks')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) console.error('[mockPhotoStore] getContentBlockRow failed:', error.message)
  return data
}

// clubId optional, same reasoning as getClubPagePhotos above.
export async function getContentBlocks(section, clubId) {
  let query = supabase
    .from('club_content_blocks')
    .select('*')
    .eq('section', section)
    .order('created_at', { ascending: true })
  if (clubId) query = query.eq('club_id', clubId)
  const { data, error } = await query
  if (error) console.error('[mockPhotoStore] getContentBlocks failed:', error.message)
  return (data ?? []).map((r) => ({
    id: r.id,
    photoUrls: r.photo_urls ?? [],
    title: r.title,
    content: r.content,
  }))
}

// files: multiple photos per block, not just one — uploaded together and
// stored as [{id, url}], same shape as meeting posters/group photos.
export async function addContentBlock(section, { title, content, files, clubId }) {
  const uploaded = await Promise.all(
    (files ?? []).map(async (file) => ({
      id: crypto.randomUUID(),
      url: await uploadClubPhoto(file, `club-page/${section}`, clubId),
    })),
  )
  const { error } = await supabase
    .from('club_content_blocks')
    .insert({ section, title, content: content || null, photo_urls: uploaded, club_id: clubId })
  if (error) {
    console.error('[mockPhotoStore] addContentBlock failed:', error.message)
    throw new Error('Could not save this block — try again in a moment.')
  }
  logAction(`VPPR added a "${section}" block: "${title}"`)
}

// Title/content only — photos on an existing block are managed
// separately (addContentBlockPhotos/removeContentBlockPhoto below), same
// split as meeting theme vs. meeting photos.
export async function updateContentBlockText(id, section, { title, content }) {
  const { error } = await supabase
    .from('club_content_blocks')
    .update({ title, content: content || null })
    .eq('id', id)
  if (error) {
    console.error('[mockPhotoStore] updateContentBlockText failed:', error.message)
    throw new Error('Could not save this block — try again in a moment.')
  }
  logAction(`VPPR updated a "${section}" block: "${title}"`)
}

export async function addContentBlockPhotos(id, section, files) {
  const clubId = getAccount()?.clubId
  const uploaded = await Promise.all(
    files.map(async (file) => ({
      id: crypto.randomUUID(),
      url: await uploadClubPhoto(file, `club-page/${section}`, clubId),
    })),
  )
  const existing = await getContentBlockRow(id)
  const { error } = await supabase
    .from('club_content_blocks')
    .update({ photo_urls: [...(existing?.photo_urls ?? []), ...uploaded] })
    .eq('id', id)
  if (error) {
    console.error('[mockPhotoStore] addContentBlockPhotos failed:', error.message)
    throw new Error('Could not add photos — try again in a moment.')
  }
  logAction(`VPPR added ${uploaded.length} photo${uploaded.length === 1 ? '' : 's'} to a "${section}" block`)
}

export async function removeContentBlockPhoto(id, section, photoId, url) {
  const existing = await getContentBlockRow(id)
  const { error } = await supabase
    .from('club_content_blocks')
    .update({ photo_urls: (existing?.photo_urls ?? []).filter((p) => p.id !== photoId) })
    .eq('id', id)
  if (error) {
    console.error('[mockPhotoStore] removeContentBlockPhoto failed:', error.message)
    throw new Error('Could not remove this photo — try again in a moment.')
  }
  await deleteClubPhoto(url)
  logAction(`VPPR removed a photo from a "${section}" block`)
}

export async function removeContentBlock(id, photoUrls) {
  const { error } = await supabase.from('club_content_blocks').delete().eq('id', id)
  if (error) {
    console.error('[mockPhotoStore] removeContentBlock failed:', error.message)
    return
  }
  await Promise.all((photoUrls ?? []).map((p) => deleteClubPhoto(p.url)))
  logAction('VPPR removed a content block from the club page')
}

// ---- ExCom profiles (photo + bio + contact, current and past) ----

// clubId optional, same reasoning as getClubPagePhotos above — the
// public ExcomPage.jsx/PastExcomPage.jsx have no real per-club routing
// yet (Phase 3), so they call this unfiltered; the authenticated VPPR
// editor passes its own club.
export async function getExcomProfiles(clubId) {
  let query = supabase.from('excom_profiles').select('*')
  if (clubId) query = query.eq('club_id', clubId)
  const { data, error } = await query
  if (error) console.error('[mockPhotoStore] getExcomProfiles failed:', error.message)
  return (data ?? []).reduce((acc, r) => {
    acc[r.member_key] = {
      photoUrl: r.photo_url,
      photoPosition: r.photo_position || '50% 50%',
      photoZoom: r.photo_zoom ?? 100,
      displayName: r.display_name || null,
      bio: r.bio,
      phone: r.phone,
      email: r.email,
    }
    return acc
  }, {})
}

export async function upsertExcomProfile(
  memberKey,
  memberName,
  { photoUrl, photoPosition, photoZoom, displayName, bio, phone, email, clubId },
) {
  const { error } = await supabase.from('excom_profiles').upsert(
    {
      member_key: memberKey,
      photo_url: photoUrl ?? null,
      photo_position: photoPosition || '50% 50%',
      photo_zoom: photoZoom || 100,
      display_name: displayName || null,
      bio: bio ?? null,
      phone: phone || null,
      email: email || null,
      updated_at: new Date().toISOString(),
      club_id: clubId,
    },
    { onConflict: 'member_key' },
  )
  if (error) {
    console.error('[mockPhotoStore] upsertExcomProfile failed:', error.message)
    return
  }
  logAction(`VPPR updated the ExCom profile for ${memberName}`)
}

// ---- Meeting photos + certificates ----

// Certificates are normalized to { id, category, winnerName, certificateSrc }
// for display. Backward-compatible with both earlier shapes — the
// certificate+presentation pair and the original single-photo
// ({ id, label, url }) shape — so certificates uploaded before this change
// still render.
function normalizeCert(c) {
  if (c.certificateUrl !== undefined || c.presentationUrl !== undefined) {
    return {
      id: c.id,
      category: c.category,
      winnerName: c.winnerName,
      certificateSrc: c.certificateUrl ?? null,
    }
  }
  // Old shape: { id, label: "Category — Name", url }.
  const [category, winnerName] = (c.label ?? '').split(' — ')
  return {
    id: c.id,
    category: category ?? c.label ?? '',
    winnerName: winnerName ?? '',
    certificateSrc: c.url ?? null,
  }
}

function fromMeetingPhotosRow(row, meeting) {
  return {
    meetingId: meeting.id,
    date: meeting.date,
    label: meeting.label,
    dateLabel: meeting.dateLabel,
    fullDateLabel: formatFullDate(meeting.date),
    theme: row?.theme ?? meeting.theme ?? '',
    posters: (row?.posters ?? []).map((p) => ({ id: p.id, src: p.url })),
    photos: (row?.photos ?? []).map((p) => ({ id: p.id, src: p.url })),
    certificates: (row?.certificates ?? []).map(normalizeCert),
    updatedAt: row?.updated_at ?? null,
  }
}

export async function getMeetingPhotos(meetingId) {
  const { data, error } = await supabase
    .from('meeting_photos')
    .select('*')
    .eq('meeting_id', meetingId)
    .maybeSingle()
  if (error) console.error('[mockPhotoStore] getMeetingPhotos failed:', error.message)
  return data
}

// Display-shape version of getMeetingPhotos — what the VPPR editor and
// the member-facing Photo Memories page both actually render.
export async function getMeetingPhotosView(meeting) {
  const row = await getMeetingPhotos(meeting.id)
  return row ? fromMeetingPhotosRow(row, meeting) : null
}

async function upsertMeetingPhotosRow(meeting, patch) {
  const existing = await getMeetingPhotos(meeting.id)
  const row = {
    meeting_id: meeting.id,
    theme: existing?.theme ?? meeting.theme ?? '',
    posters: existing?.posters ?? [],
    photos: existing?.photos ?? [],
    certificates: existing?.certificates ?? [],
    ...patch,
    updated_at: new Date().toISOString(),
    club_id: meeting.clubId,
  }
  const { error } = await supabase.from('meeting_photos').upsert(row, { onConflict: 'meeting_id' })
  if (error) {
    console.error('[mockPhotoStore] upsertMeetingPhotosRow failed:', error.message)
    throw new Error('Could not save — try again in a moment.')
  }
  return fromMeetingPhotosRow(row, meeting)
}

// Every meeting-photos action below saves immediately (no separate
// "submit" step) — so whatever the VPPR uploaded is always the real,
// editable state, visible and changeable any time they come back to
// this meeting's date, matching every other photo section in this app.

export async function saveMeetingTheme(meeting, theme) {
  const next = await upsertMeetingPhotosRow(meeting, { theme })
  logAction(`VPPR set the theme for ${meeting.dateLabel}`)
  return next
}

// Multiple posters per meeting — same "accumulate, remove individually"
// pattern as group photos, not a single replaceable image.
export async function addMeetingPosters(meeting, files) {
  const uploaded = await Promise.all(
    files.map(async (file) => ({
      id: crypto.randomUUID(),
      url: await uploadClubPhoto(file, `meetings/${meeting.id}/posters`, meeting.clubId),
    })),
  )
  const existing = await getMeetingPhotos(meeting.id)
  const next = await upsertMeetingPhotosRow(meeting, {
    posters: [...(existing?.posters ?? []), ...uploaded],
  })
  logAction(`VPPR added ${uploaded.length} poster${uploaded.length === 1 ? '' : 's'} for ${meeting.dateLabel}`)
  return next
}

export async function removeMeetingPoster(meeting, posterId, url) {
  const existing = await getMeetingPhotos(meeting.id)
  const next = await upsertMeetingPhotosRow(meeting, {
    posters: (existing?.posters ?? []).filter((p) => p.id !== posterId),
  })
  await deleteClubPhoto(url)
  logAction(`VPPR removed a poster from ${meeting.dateLabel}`)
  return next
}

export async function addMeetingGroupPhotos(meeting, files) {
  const uploaded = await Promise.all(
    files.map(async (file) => ({
      id: crypto.randomUUID(),
      url: await uploadClubPhoto(file, `meetings/${meeting.id}`, meeting.clubId),
    })),
  )
  const existing = await getMeetingPhotos(meeting.id)
  const isFirstUpload = (existing?.photos ?? []).length === 0
  const next = await upsertMeetingPhotosRow(meeting, {
    photos: [...(existing?.photos ?? []), ...uploaded],
  })
  logAction(`VPPR added ${uploaded.length} photo${uploaded.length === 1 ? '' : 's'} for ${meeting.dateLabel}`)
  // Points score off the first real upload for this meeting, not every
  // subsequent add — "photos submitted on time" means it happened once,
  // promptly, not that every edit afterward should re-check the window.
  if (isFirstUpload) await scorePhotosSubmission(meeting, new Date().toISOString())
  return next
}

export async function removeMeetingGroupPhoto(meeting, photoId, url) {
  const existing = await getMeetingPhotos(meeting.id)
  const next = await upsertMeetingPhotosRow(meeting, {
    photos: (existing?.photos ?? []).filter((p) => p.id !== photoId),
  })
  await deleteClubPhoto(url)
  logAction(`VPPR removed a photo from ${meeting.dateLabel}`)
  return next
}

// photos is the display-shape array ({id, src}) already reordered by the
// caller — just persists that order as-is (mapped back to {id, url}).
export async function reorderMeetingGroupPhotos(meeting, photos) {
  const next = await upsertMeetingPhotosRow(meeting, {
    photos: photos.map((p) => ({ id: p.id, url: p.src })),
  })
  logAction(`VPPR reordered photos for ${meeting.dateLabel}`)
  return next
}

// New certificates append even when the category already has winners.
// Editing targets one certificate by ID and preserves its photo unless replaced.
export async function addMeetingCertificate(meeting, { certificateId, category, winnerName, certificateFile }) {
  const existing = await getMeetingPhotos(meeting.id)
  const certificates = existing?.certificates ?? []
  const replaced = certificateId ? certificates.find((c) => c.id === certificateId) : null
  if (certificateId && !replaced) throw new Error('This certificate no longer exists. Refresh and try again.')
  const previousUrl = replaced ? normalizeCert(replaced).certificateSrc : null
  const certificateUrl = certificateFile
    ? await uploadClubPhoto(certificateFile, `meetings/${meeting.id}/certificates`, meeting.clubId)
    : previousUrl
  const certificate = { ...replaced, id: replaced?.id ?? crypto.randomUUID(), category, winnerName, certificateUrl }
  const next = await upsertMeetingPhotosRow(meeting, {
    certificates: replaced
      ? certificates.map((c) => c.id === certificateId ? certificate : c)
      : [...certificates, certificate],
  })
  if (certificateFile && previousUrl && previousUrl !== certificateUrl) await deleteClubPhoto(previousUrl)
  logAction(`VPPR set "${category}" to ${winnerName} for ${meeting.dateLabel}`)
  return next
}

// For the member-facing Photo Memories page — every meeting that has at
// least a poster, a photo, or a certificate uploaded, latest meeting
// date first (not upload/edit time — a meeting edited more recently
// shouldn't jump ahead of a chronologically later one).
export async function getAllMeetingPhotos(meetings, invitedOnly = false) {
  if(invitedOnly && !meetings.length)return []
  let query=supabase.from('meeting_photos').select('*')
  query=invitedOnly ? query.in('meeting_id',meetings.map((meeting)=>meeting.id)) : query.eq('club_id',getAccount()?.clubId)
  const {data,error}=await query
  if (error) console.error('[mockPhotoStore] getAllMeetingPhotos failed:', error.message)
  const rows = data ?? []
  return rows
    .map((row) => {
      const meeting = meetings.find((m) => m.id === row.meeting_id && !m.cancelled)
      return meeting ? fromMeetingPhotosRow(row, meeting) : null
    })
    .filter((m) => m && (m.posters.length > 0 || m.photos.length > 0 || m.certificates.length > 0))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
}
