import SaveButton from '../components/SaveButton.jsx'
import LoadingSkeleton from '../components/LoadingSkeleton.jsx'
import { useEffect, useState } from 'react'
import {
  Award,
  CalendarDays,
  History,
  Image as ImageIcon,
  ImagePlus,
  Images,
  Pencil,
  Plus,
  Trash2,
  UploadCloud,
  UsersRound,
  X,
} from 'lucide-react'
import MemberLayout from '../components/MemberLayout.jsx'
import Avatar from '../components/Avatar.jsx'
import PhotoLightbox from '../components/PhotoLightbox.jsx'
import CancelledMeetingNotice from '../components/CancelledMeetingNotice.jsx'
import { createMeetingForDate, getMeetings, renameMeeting } from '../lib/mockRolesStore.js'
import { currentExcom } from '../data/excom.js'
import { uploadClubPhoto } from '../lib/storage.js'
import {
  addClubPagePhoto,
  addContentBlock,
  addContentBlockPhotos,
  addMeetingCertificate,
  addMeetingGroupPhotos,
  addMeetingPosters,
  getClubPagePhotos,
  getContentBlocks,
  getExcomProfiles,
  getMeetingPhotosView,
  getPhotoUploadLog,
  removeClubPagePhoto,
  removeContentBlock,
  removeContentBlockPhoto,
  removeMeetingGroupPhoto,
  removeMeetingPoster,
  reorderMeetingGroupPhotos,
  saveMeetingTheme,
  updateContentBlockText,
  upsertExcomProfile,
} from '../lib/mockPhotoStore.js'
import { getAccount } from '../lib/mockAuth.js'

const CLUB_PAGE_SECTIONS = [
  { id: 'hero', label: 'Main Banner' },
  { id: 'story', label: 'Our Story' },
  { id: 'achievements', label: 'Achievements' },
]

const TABS = [
  { id: 'club', label: "Upload Photos on Club's Page", icon: Images },
  { id: 'meeting', label: 'Upload Meeting Photos & Certificates', icon: CalendarDays },
  { id: 'excom', label: 'ExCom Profiles', icon: UsersRound },
]

const CERT_CATEGORIES = [
  'Best Main Role Taker',
  'Best Auxiliary Role Player',
  'Best Speaker',
  'Best Evaluator',
  'Best Listener',
  'Best Table Topic Speaker',
]

function timeAgo(isoString) {
  const diffMs = Date.now() - new Date(isoString).getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min${mins > 1 ? 's' : ''} ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`
  const days = Math.floor(hours / 24)
  return `${days} day${days > 1 ? 's' : ''} ago`
}

function MainBannerUploader() {
  const [photos, setPhotos] = useState([])
  const [loadingPhotos, setLoadingPhotos] = useState(true)
  const [photoLoadError, setPhotoLoadError] = useState(false)
  const [uploading, setUploading] = useState(false)

  function refresh() {
    getClubPagePhotos('hero', getAccount()?.clubId).then(setPhotos).catch(() => setPhotoLoadError(true)).finally(() => setLoadingPhotos(false))
  }

  useEffect(() => {
    refresh()
  }, [])

  async function handleFiles(e) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0) return
    setUploading(true)
    for (const file of files) {
      await addClubPagePhoto('hero', file, getAccount()?.clubId)
    }
    setUploading(false)
    refresh()
  }

  async function handleRemove(photo) {
    await removeClubPagePhoto(photo.id, photo.url)
    refresh()
  }

  return (
    <div className="rounded-3xl border border-accent/30 bg-white p-6">
      <label className="mt-1 flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-accent/40 p-8 text-center transition hover:border-primary">
        <UploadCloud size={24} className="text-primary" />
        <span className="text-sm font-medium text-ink">
          {uploading ? 'Uploading…' : 'Click to choose photos'}
        </span>
        <span className="text-xs text-ink/50">or drag and drop image files</span>
        <input
          type="file"
          accept="image/*"
          multiple
          disabled={uploading}
          onChange={handleFiles}
          className="hidden"
        />
      </label>

      {loadingPhotos ? <LoadingSkeleton compact label="Loading banner photos">
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">{[0, 1, 2].map((photo) => <div key={photo} className="skeleton-shimmer aspect-square rounded-xl" />)}</div>
      </LoadingSkeleton>
        : photoLoadError ? <p role="alert" className="mt-3 text-red-800">Could not load photos. Reload to try again.</p> : photos.length > 0 ? (
        <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
          {photos.map((photo) => (
            <div key={photo.id} className="group relative aspect-square overflow-hidden rounded-xl">
              <img src={photo.url} alt="" className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => handleRemove(photo)}
                aria-label="Remove photo"
                className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink/60 text-cream opacity-0 transition group-hover:opacity-100"
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-sm text-ink/50">
          No photos uploaded yet — the club page's banner will show a plain color background until you add some.
        </p>
      )}
    </div>
  )
}

// Shared editor for "Our Story" / "Achievements" content blocks (photos +
// title + text, repeatable) — same shape and UI for both sections. A
// block can hold multiple photos, not just one: for an existing block,
// adding/removing a photo saves immediately (same pattern as Meeting
// Posters); for a brand-new block that has no id yet, chosen files are
// staged locally and uploaded together when the block itself is saved.
function ContentBlocksEditor({ section }) {
  const [blocks, setBlocks] = useState([])
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [existingPhotos, setExistingPhotos] = useState([])
  const [stagedFiles, setStagedFiles] = useState([])
  const [savingPhotos, setSavingPhotos] = useState(false)
  const [saving, setSaving] = useState(false)

  const savedBlock = blocks.find((block) => block.id === editingId)
  const unchanged = Boolean(savedBlock) && title === savedBlock.title && content === (savedBlock.content ?? '')

  function refresh() {
    getContentBlocks(section, getAccount()?.clubId).then(setBlocks)
  }

  useEffect(() => {
    refresh()
    setFormOpen(false)
  }, [section])

  function startAdd() {
    setEditingId(null)
    setTitle('')
    setContent('')
    setExistingPhotos([])
    setStagedFiles([])
    setFormOpen(true)
  }

  function startEdit(block) {
    setEditingId(block.id)
    setTitle(block.title)
    setContent(block.content ?? '')
    setExistingPhotos(block.photoUrls ?? [])
    setStagedFiles([])
    setFormOpen(true)
  }

  async function handlePhotoFilesChosen(e) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0) return
    if (!editingId) {
      setStagedFiles((prev) => [
        ...prev,
        ...files.map((file) => ({ file, previewUrl: URL.createObjectURL(file) })),
      ])
      return
    }
    setSavingPhotos(true)
    try {
      await addContentBlockPhotos(editingId, section, files)
      const fresh = await getContentBlocks(section, getAccount()?.clubId)
      setExistingPhotos(fresh.find((b) => b.id === editingId)?.photoUrls ?? [])
      setBlocks(fresh)
    } catch (err) {
      window.alert(err.message)
    } finally {
      setSavingPhotos(false)
    }
  }

  function removeStagedFile(index) {
    setStagedFiles((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleRemoveExistingPhoto(photo) {
    setSavingPhotos(true)
    try {
      await removeContentBlockPhoto(editingId, section, photo.id, photo.url)
      setExistingPhotos((prev) => prev.filter((p) => p.id !== photo.id))
      refresh()
    } catch (err) {
      window.alert(err.message)
    } finally {
      setSavingPhotos(false)
    }
  }

  async function handleSave() {
    if (!title.trim() || unchanged || saving) return
    setSaving(true)
    try {
      const block = editingId
        ? await updateContentBlockText(editingId, section, { title: title.trim(), content: content.trim() })
        : await addContentBlock(section, {
          title: title.trim(),
          content: content.trim(),
          files: stagedFiles.map((item) => item.file),
          clubId: getAccount()?.clubId,
        })
      setBlocks((current) => editingId ? current.map((item) => item.id === editingId ? block : item) : [...current, block])
      startEdit(block)
    } catch (err) {
      window.alert(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(block) {
    await removeContentBlock(block.id, block.photoUrls)
    refresh()
  }

  return (
    <div className="space-y-3">
      {blocks.map((block) => {
        const photos = block.photoUrls ?? []
        return (
          <div
            key={block.id}
            className="flex items-center gap-3 rounded-2xl border border-accent/30 bg-white p-4"
          >
            {photos.length > 0 ? (
              <div className="relative h-14 w-14 shrink-0">
                <img src={photos[0].url} alt="" className="h-14 w-14 rounded-xl object-cover" />
                {photos.length > 1 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1 text-[10px] font-semibold text-cream">
                    +{photos.length - 1}
                  </span>
                )}
              </div>
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-cream text-ink/30">
                <ImageIcon size={20} />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-ink">{block.title}</p>
              {block.content && <p className="truncate text-xs text-ink/50">{block.content}</p>}
            </div>
            <button
              type="button"
              onClick={() => startEdit(block)}
              aria-label="Edit block"
              className="rounded-lg p-1.5 text-ink/40 transition hover:bg-cream hover:text-primary"
            >
              <Pencil size={15} />
            </button>
            <button
              type="button"
              onClick={() => handleDelete(block)}
              aria-label="Delete block"
              className="rounded-lg p-1.5 text-ink/40 transition hover:bg-red-50 hover:text-red-600"
            >
              <Trash2 size={15} />
            </button>
          </div>
        )
      })}

      {!formOpen ? (
        <button
          type="button"
          onClick={startAdd}
          className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-accent/50 px-4 py-3 text-sm font-semibold text-ink/60 transition hover:border-primary hover:text-primary"
        >
          <Plus size={15} />
          Add Block
        </button>
      ) : (
        <div className="rounded-3xl border border-accent/30 bg-white p-6">
          <label className="text-xs font-medium text-ink/60">Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. How We Started"
            className="mt-1.5 w-full rounded-xl border border-accent/40 bg-cream px-3.5 py-2.5 text-sm text-ink placeholder:text-ink/40 focus:border-primary focus:outline-none"
          />

          <label className="mt-4 block text-xs font-medium text-ink/60">Content</label>
          <textarea
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write a few paragraphs..."
            className="mt-1.5 w-full resize-none rounded-xl border border-accent/40 bg-cream px-3.5 py-2.5 text-sm text-ink placeholder:text-ink/40 focus:border-primary focus:outline-none"
          />

          <label className="mt-4 block text-xs font-medium text-ink/60">
            Photos <span className="text-ink/40">(optional, add as many as you like)</span>
          </label>

          {(existingPhotos.length > 0 || stagedFiles.length > 0) && (
            <div className="mt-2 grid grid-cols-3 gap-2.5 sm:grid-cols-4">
              {existingPhotos.map((photo) => (
                <div key={photo.id} className="group relative aspect-square overflow-hidden rounded-xl">
                  <img src={photo.url} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => handleRemoveExistingPhoto(photo)}
                    disabled={savingPhotos}
                    aria-label="Remove photo"
                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink/60 text-cream opacity-0 transition group-hover:opacity-100 disabled:opacity-40"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
              {stagedFiles.map((staged, index) => (
                <div key={staged.previewUrl} className="group relative aspect-square overflow-hidden rounded-xl">
                  <img src={staged.previewUrl} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removeStagedFile(index)}
                    aria-label="Remove photo"
                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink/60 text-cream opacity-0 transition group-hover:opacity-100"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <label className="mt-3 flex w-fit cursor-pointer items-center gap-1.5 rounded-xl border border-primary px-4 py-2 text-sm font-semibold text-primary transition hover:bg-primary hover:text-cream">
            <ImagePlus size={15} />
            {savingPhotos ? 'Saving…' : 'Add photos'}
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={savingPhotos}
              onChange={handlePhotoFilesChosen}
              className="hidden"
            />
          </label>

          <div className="mt-5 flex gap-3">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="flex-1 rounded-xl border border-accent/40 px-4 py-2.5 text-sm font-semibold text-ink/70 transition hover:bg-cream"
            >
              {unchanged ? 'Close' : 'Cancel'}
            </button>
            <SaveButton
              type="button"
              onClick={handleSave}
              saving={saving} saved={unchanged}
              disabled={!title.trim() || saving}
              className="flex-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-cream shadow-md shadow-primary/20 transition enabled:hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-40"
            >
              Save Block
            </SaveButton>
          </div>
        </div>
      )}
    </div>
  )
}

function ClubPageTab() {
  const [activeSection, setActiveSection] = useState('hero')

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {CLUB_PAGE_SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setActiveSection(s.id)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${
              activeSection === s.id
                ? 'bg-primary text-cream'
                : 'border border-accent/30 bg-white text-ink/70 hover:border-primary/50'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {activeSection === 'hero' && <MainBannerUploader />}
        {activeSection === 'story' && <ContentBlocksEditor section="story" />}
        {activeSection === 'achievements' && <ContentBlocksEditor section="achievements" />}
      </div>
    </div>
  )
}

function MeetingPhotosTab({ log, refreshLog }) {
  const [meetings, setMeetings] = useState([])
  const [selectedDate, setSelectedDate] = useState('')
  const [uploaded, setUploaded] = useState(null)
  const [theme, setTheme] = useState('')
  const [savingTheme, setSavingTheme] = useState(false)
  const [labelDraft, setLabelDraft] = useState('')
  const [savingLabel, setSavingLabel] = useState(false)
  const [addingPhotos, setAddingPhotos] = useState(false)
  const [certCategory, setCertCategory] = useState(CERT_CATEGORIES[0])
  const [editingCertId, setEditingCertId] = useState(null)
  const [certWinner, setCertWinner] = useState('')
  const [certFile, setCertFile] = useState(null)
  const [certPreview, setCertPreview] = useState(null)
  const [additionalWinners, setAdditionalWinners] = useState([])
  const [addingCert, setAddingCert] = useState(false)
  const [savingCertificateRow, setSavingCertificateRow] = useState(null)
  const [lightboxUrl, setLightboxUrl] = useState(null)
  const [addingMeeting, setAddingMeeting] = useState(false)
  const [addingPoster, setAddingPoster] = useState(false)
  const [draggedPhotoId, setDraggedPhotoId] = useState(null)

  function refreshMeetings() {
    return getMeetings().then((fetched) => {
      setMeetings(fetched)
      setSelectedDate((prev) => prev || fetched[0]?.date || '')
    })
  }

  useEffect(() => {
    refreshMeetings()
  }, [])

  async function handleAddMeeting() {
    setAddingMeeting(true)
    try {
      await createMeetingForDate(selectedDate)
      await refreshMeetings()
    } catch (err) {
      window.alert(err.message)
    }
    setAddingMeeting(false)
  }

  const activeMeeting = meetings.find((m) => m.date === selectedDate)

  function refresh() {
    if (!activeMeeting) return
    getMeetingPhotosView(activeMeeting).then((view) => {
      setUploaded(view)
      setTheme(view?.theme ?? '')
    })
  }

  useEffect(() => {
    if (activeMeeting) refresh()
    else {
      setUploaded(null)
      setTheme('')
    }
    setLabelDraft(activeMeeting?.label ?? '')
  }, [activeMeeting?.id])

  async function handleLabelBlur() {
    const trimmed = labelDraft.trim()
    if (!activeMeeting || !trimmed || trimmed === activeMeeting.label) {
      setLabelDraft(activeMeeting?.label ?? '')
      return
    }
    setSavingLabel(true)
    try {
      await renameMeeting(activeMeeting.id, trimmed)
      await refreshMeetings()
    } catch (err) {
      window.alert(err.message)
      setLabelDraft(activeMeeting.label)
    }
    setSavingLabel(false)
  }

  function resetCertForm() {
    setAdditionalWinners([])
    setEditingCertId(null)
    setCertCategory(CERT_CATEGORIES[0])
    setCertWinner('')
    setCertFile(null)
    setCertPreview(null)
  }

  function handleDateChange(date) {
    setSelectedDate(date)
    resetCertForm()
  }

  async function handleThemeBlur() {
    if (!activeMeeting) return
    setSavingTheme(true)
    try {
      setUploaded(await saveMeetingTheme(activeMeeting, theme))
      refreshLog()
    } catch (err) {
      window.alert(err.message)
    }
    setSavingTheme(false)
  }

  async function handlePhotoFiles(e) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0) return
    setAddingPhotos(true)
    try {
      setUploaded(await addMeetingGroupPhotos(activeMeeting, files))
      refreshLog()
    } catch (err) {
      window.alert(err.message)
    }
    setAddingPhotos(false)
  }

  async function handleRemovePhoto(photo) {
    try {
      setUploaded(await removeMeetingGroupPhoto(activeMeeting, photo.id, photo.src))
      refreshLog()
    } catch (err) {
      window.alert(err.message)
    }
  }

  // Optimistically reorders locally first (instant feedback while
  // dragging), then persists — same list either drives the display or
  // gets overwritten by the real saved order on success/failure.
  async function handlePhotoDrop(targetPhoto) {
    const draggedId = draggedPhotoId
    setDraggedPhotoId(null)
    if (!draggedId || draggedId === targetPhoto.id || !uploaded) return
    const photos = uploaded.photos
    const fromIndex = photos.findIndex((p) => p.id === draggedId)
    const toIndex = photos.findIndex((p) => p.id === targetPhoto.id)
    if (fromIndex === -1 || toIndex === -1) return
    const reordered = [...photos]
    const [moved] = reordered.splice(fromIndex, 1)
    reordered.splice(toIndex, 0, moved)
    setUploaded((prev) => ({ ...prev, photos: reordered }))
    try {
      setUploaded(await reorderMeetingGroupPhotos(activeMeeting, reordered))
      refreshLog()
    } catch (err) {
      window.alert(err.message)
      setUploaded((prev) => ({ ...prev, photos }))
    }
  }

  async function handlePosterFiles(e) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0) return
    setAddingPoster(true)
    try {
      setUploaded(await addMeetingPosters(activeMeeting, files))
      refreshLog()
    } catch (err) {
      window.alert(err.message)
    }
    setAddingPoster(false)
  }

  async function handleRemovePoster(poster) {
    try {
      setUploaded(await removeMeetingPoster(activeMeeting, poster.id, poster.src))
      refreshLog()
    } catch (err) {
      window.alert(err.message)
    }
  }

  function handleCertFileChange(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setCertFile(file)
    setCertPreview(URL.createObjectURL(file))
  }

  function handleEditCertificate(cert) {
    setAdditionalWinners([])
    setEditingCertId(cert.id)
    setCertCategory(cert.category)
    setCertWinner(cert.winnerName)
    setCertFile(null)
    setCertPreview(cert.certificateSrc)
  }

  function handleAdditionalCertificate() {
    setAdditionalWinners((rows) => [...rows, { id: crypto.randomUUID(), name: '', file: null, preview: null }])
  }

  function updateAdditionalWinner(id, patch) {
    setAdditionalWinners((rows) => rows.map((row) => row.id === id ? { ...row, ...patch } : row))
  }

  async function saveAdditionalWinner(row) {
    if (!row.name.trim() || addingCert || certificateUnchanged(row.certificateId, row.name, row.file)) return
    setAddingCert(true)
    setSavingCertificateRow(row.id)
    try {
      const next = await addMeetingCertificate(activeMeeting, {
        certificateId: row.certificateId,
        category: certCategory,
        winnerName: row.name.trim(),
        certificateFile: row.file,
      })
      const certificate = row.certificateId
        ? next.certificates.find((item) => item.id === row.certificateId)
        : next.certificates.at(-1)
      setUploaded(next)
      updateAdditionalWinner(row.id, { certificateId: certificate.id, name: certificate.winnerName, file: null, preview: certificate.certificateSrc })
      refreshLog()
    } catch (err) {
      window.alert(err.message)
    } finally {
      setAddingCert(false)
      setSavingCertificateRow(null)
    }
  }

  const editingExisting = editingCertId !== null

  function certificateUnchanged(id, winner, file) {
    const certificate = uploaded?.certificates?.find((item) => item.id === id)
    return Boolean(certificate) && !file && winner === certificate.winnerName && certCategory === certificate.category
  }

  const certificateSaved = certificateUnchanged(editingCertId, certWinner, certFile)
  async function handleAddCertificate() {
    if (!certWinner.trim() || addingCert || certificateSaved) return
    setAddingCert(true)
    try {
      const next = await addMeetingCertificate(activeMeeting, {
        certificateId: editingCertId,
        category: certCategory,
        winnerName: certWinner.trim(),
        certificateFile: certFile,
      })
      const certificate = editingCertId
        ? next.certificates.find((item) => item.id === editingCertId)
        : next.certificates.at(-1)
      setUploaded(next)
      setEditingCertId(certificate.id)
      setCertWinner(certificate.winnerName)
      setCertFile(null)
      setCertPreview(certificate.certificateSrc)
      refreshLog()
    } catch (err) {
      window.alert(err.message)
    }
    setAddingCert(false)
  }

  return (
    <div className="space-y-6">
      {/* Date picker */}
      <div className="flex items-center gap-2">
        <CalendarDays size={16} className="text-primary" />
        <input
          type="date"
          value={selectedDate}
          onChange={(e) => handleDateChange(e.target.value)}
          className="rounded-xl border border-accent/40 bg-white px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
        />
        {activeMeeting && (
          <input
            type="text"
            value={labelDraft}
            onChange={(e) => setLabelDraft(e.target.value)}
            onBlur={handleLabelBlur}
            className="w-28 rounded-xl border border-accent/40 bg-white px-3 py-2 text-sm font-semibold text-ink focus:border-primary focus:outline-none"
          />
        )}
        {(savingTheme || savingLabel) && (
          <span className="text-xs font-medium text-primary">Saving…</span>
        )}
      </div>

      {!activeMeeting ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-ink/50">No meeting scheduled for this date.</p>
          <button
            type="button"
            onClick={handleAddMeeting}
            disabled={addingMeeting}
            className="flex items-center gap-1.5 rounded-xl border border-primary px-3 py-1.5 text-xs font-semibold text-primary transition enabled:hover:bg-primary enabled:hover:text-cream disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus size={13} />
            {addingMeeting ? 'Adding…' : 'Add this meeting'}
          </button>
        </div>
      ) : activeMeeting.cancelled ? (
        <CancelledMeetingNotice
          dateLabel={activeMeeting.dateLabel}
          reason={activeMeeting.cancelReason}
        />
      ) : (
        <>
          {/* Theme */}
          <div className="rounded-3xl border border-accent/30 bg-white p-6">
            <label className="text-xs font-medium text-ink/60">
              Meeting Theme <span className="text-ink/40">(optional)</span>
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                type="text"
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
                onBlur={handleThemeBlur}
                placeholder="e.g. Turning Points"
                className="w-full rounded-xl border border-accent/40 bg-cream px-3.5 py-2.5 text-sm text-ink placeholder:text-ink/40 focus:border-primary focus:outline-none"
              />
              <button
                type="button"
                onClick={handleThemeBlur}
                disabled={savingTheme}
                className="shrink-0 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-cream shadow-sm shadow-primary/20 transition enabled:hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-40"
              >
                Save
              </button>
            </div>
          </div>

          {/* Posters */}
          <div className="rounded-3xl border border-accent/30 bg-white p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ImageIcon size={16} className="text-primary" />
              Meeting Posters
            </div>

            <label className="mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-accent/40 p-8 text-center transition hover:border-primary">
              <UploadCloud size={24} className="text-primary" />
              <span className="text-sm font-medium text-ink">
                {addingPoster ? 'Uploading…' : 'Click to choose posters'}
              </span>
              <span className="text-xs text-ink/50">or drag and drop image files — add as many as you like</span>
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={addingPoster}
                onChange={handlePosterFiles}
                className="hidden"
              />
            </label>

            {uploaded?.posters.length > 0 && (
              <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
                {uploaded.posters.map((poster) => (
                  <div key={poster.id} className="group relative aspect-square overflow-hidden rounded-xl">
                    <img
                      src={poster.src}
                      alt=""
                      onClick={() => setLightboxUrl(poster.src)}
                      className="h-full w-full cursor-pointer object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemovePoster(poster)}
                      aria-label="Remove poster"
                      className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink/60 text-cream opacity-0 transition group-hover:opacity-100"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Group photos */}
          <div className="rounded-3xl border border-accent/30 bg-white p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Images size={16} className="text-primary" />
              Group Photos
            </div>

            <label className="mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-accent/40 p-8 text-center transition hover:border-primary">
              <UploadCloud size={24} className="text-primary" />
              <span className="text-sm font-medium text-ink">
                {addingPhotos ? 'Uploading…' : 'Click to choose photos'}
              </span>
              <span className="text-xs text-ink/50">or drag and drop image files — add as many as you like</span>
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={addingPhotos}
                onChange={handlePhotoFiles}
                className="hidden"
              />
            </label>

            {uploaded?.photos.length > 0 && (
              <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
                {uploaded.photos.map((photo) => (
                  <div
                    key={photo.id}
                    draggable
                    onDragStart={() => setDraggedPhotoId(photo.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handlePhotoDrop(photo)}
                    onDragEnd={() => setDraggedPhotoId(null)}
                    className={`group relative aspect-square cursor-move overflow-hidden rounded-xl transition ${
                      draggedPhotoId === photo.id ? 'opacity-40' : ''
                    }`}
                  >
                    <img
                      src={photo.src}
                      alt=""
                      onClick={() => setLightboxUrl(photo.src)}
                      className="h-full w-full cursor-pointer object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(photo)}
                      aria-label="Remove photo"
                      className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink/60 text-cream opacity-0 transition group-hover:opacity-100"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Certificates */}
          <div className="rounded-3xl border border-accent/30 bg-white p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Award size={16} className="text-primary" />
              Certificates
            </div>
            <p className="mt-1 text-xs text-ink/40">
              Use +1 to add another winner for any award. Each certificate can be edited separately.
            </p>

            {uploaded?.certificates.length > 0 && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {uploaded.certificates.map((cert) => (
                  <div
                    key={cert.id}
                    className={`relative rounded-xl border bg-cream p-3 ${
                      cert.id === editingCertId
                        ? 'border-primary ring-1 ring-primary/40'
                        : 'border-accent/30'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleEditCertificate(cert)}
                      disabled={addingCert}
                      aria-label={`Edit ${cert.category} certificate for ${cert.winnerName}`}
                      className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-ink/60 text-cream transition hover:bg-ink/80"
                    >
                      <Pencil size={12} />
                    </button>
                    <p className="pr-6 text-xs font-semibold text-ink">{cert.category}</p>
                    <p className="text-xs text-ink/60">{cert.winnerName}</p>
                    <div className="mt-2">
                      {cert.certificateSrc ? (
                        <img
                          src={cert.certificateSrc}
                          alt="Certificate"
                          onClick={() => setLightboxUrl(cert.certificateSrc)}
                          className="h-20 w-full cursor-pointer rounded-lg object-cover"
                        />
                      ) : (
                        <div className="flex h-20 items-center justify-center rounded-lg bg-accent/10 text-[10px] text-ink/40">
                          No certificate photo
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-5 rounded-2xl border border-dashed border-accent/40 p-4">
              {editingExisting && (
                <p className="mb-3 text-xs font-medium text-primary">
                  Editing "{certCategory}" — change the name and/or photo, then save.
                  <button type="button" disabled={addingCert} onClick={resetCertForm} className="ml-3 underline">
                    {certificateSaved ? 'Add new certificate' : 'Cancel edit'}
                  </button>
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-medium text-ink/60">Award</label>
                  <div className="flex items-center gap-2">
                  <select
                    value={certCategory}
                    disabled={addingCert}
                    onChange={(e) => setCertCategory(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-accent/40 bg-cream px-3.5 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
                  >
                    {CERT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAdditionalCertificate}
                    disabled={addingCert}
                    aria-label={`Add another winner for ${certCategory}`}
                    className="mt-1 shrink-0 rounded-xl border border-primary px-3 py-2.5 text-sm font-bold text-primary hover:bg-cream disabled:opacity-40"
                  >
                    +1
                  </button>
                  </div>
                  <p className="mt-1 text-xs text-ink/60" aria-live="polite">
                    {certCategory}: {(uploaded?.certificates?.filter((cert) => cert.category === certCategory).length ?? 0) + (editingExisting ? 0 : 1) + additionalWinners.filter((row) => !row.certificateId).length} winners (including unsaved entries)
                  </p>
                </div>
                <div>
                  <label className="text-xs font-medium text-ink/60">Winner's name</label>
                  <input
                    type="text"
                    value={certWinner}
                    disabled={addingCert}
                    onChange={(e) => setCertWinner(e.target.value)}
                    placeholder="e.g. Vikram"
                    className="mt-1 w-full rounded-xl border border-accent/40 bg-cream px-3.5 py-2.5 text-sm text-ink placeholder:text-ink/40 focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-3">
                <label
                  className={`flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                    certWinner.trim()
                      ? 'cursor-pointer border-primary text-primary hover:bg-primary hover:text-cream'
                      : 'cursor-not-allowed border-accent/30 text-ink/30'
                  }`}
                >
                  <ImagePlus size={15} />
                  Certificate photo
                  <input
                    type="file"
                    accept="image/*"
                    disabled={!certWinner.trim() || addingCert}
                    onChange={handleCertFileChange}
                    className="hidden"
                  />
                </label>
                {certPreview && (
                  <img src={certPreview} alt="" className="mt-2 h-16 w-full rounded-lg object-cover" />
                )}
              </div>

              <SaveButton
                type="button"
                onClick={handleAddCertificate}
                saving={addingCert && savingCertificateRow === null} saved={certificateSaved}
                disabled={!certWinner.trim() || addingCert}
                className="mt-4 flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-cream shadow-md shadow-primary/20 transition enabled:hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-40"
              >
                {editingExisting ? 'Save Certificate' : 'Add Certificate'}
              </SaveButton>
              {additionalWinners.map((row, index) => (
                <div key={row.id} className="mt-4 space-y-3 rounded-xl border border-accent/40 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">{certCategory} — additional winner {index + 1}</p>
                    <button type="button" disabled={addingCert} onClick={() => setAdditionalWinners((rows) => rows.filter((entry) => entry.id !== row.id))} className="text-xs text-ink/60 underline">{row.certificateId ? 'Close' : 'Remove'}</button>
                  </div>
                  <label className="block text-xs font-medium text-ink/60">
                    Winner's name
                    <input type="text" value={row.name} disabled={addingCert} onChange={(e) => updateAdditionalWinner(row.id, { name: e.target.value })} placeholder="e.g. Vikram" className="mt-1 w-full rounded-xl border border-accent/40 bg-cream px-3.5 py-2.5 text-sm text-ink" />
                  </label>
                  <label className="block text-xs font-medium text-ink/60">
                    Certificate photo
                    <input type="file" accept="image/*" disabled={addingCert || !row.name.trim()} onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (file) updateAdditionalWinner(row.id, { file, preview: URL.createObjectURL(file) })
                    }} className="mt-1 block w-full text-sm" />
                  </label>
                  {row.preview && <img src={row.preview} alt="Certificate preview" className="h-16 w-full rounded-lg object-cover" />}
                  <SaveButton type="button" saving={savingCertificateRow === row.id} saved={certificateUnchanged(row.certificateId, row.name, row.file)}
                    disabled={addingCert || !row.name.trim()} onClick={() => saveAdditionalWinner(row)}
                    className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-cream disabled:opacity-40">Save Certificate</SaveButton>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Activity log */}
      <div className="rounded-3xl border border-accent/30 bg-white p-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <History size={16} className="text-primary" />
          Upload History
        </div>
        {log.length > 0 ? (
          <ul className="mt-4 space-y-4">
            {log.map((entry) => (
              <li key={entry.id} className="border-l-2 border-accent/30 pl-3">
                <p className="text-sm leading-snug text-ink/80">{entry.message}</p>
                <p className="mt-0.5 text-xs text-ink/40">{timeAgo(entry.time)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-ink/50">No uploads yet.</p>
        )}
      </div>

      <PhotoLightbox url={lightboxUrl} onClose={() => setLightboxUrl(null)} />
    </div>
  )
}

function ExcomProfilesTab({ refreshLog }) {
  const [profiles, setProfiles] = useState({})
  const [selectedId, setSelectedId] = useState(currentExcom[0]?.id ?? null)
  const [nameDraft, setNameDraft] = useState('')
  const [bioDraft, setBioDraft] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [posX, setPosX] = useState(50)
  const [posY, setPosY] = useState(50)
  const [zoom, setZoom] = useState(100)
  const [saving, setSaving] = useState(false)
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState(null)

  function refresh() {
    getExcomProfiles(getAccount()?.clubId).then(setProfiles)
  }

  useEffect(() => {
    refresh()
  }, [])

  const selected = currentExcom.find((m) => m.id === selectedId)
  const selectedProfile = profiles[selectedId]
  const photoPosition = `${posX}% ${posY}%`
  const unchanged = Boolean(selectedProfile) && !photoFile
    && nameDraft === (selectedProfile.displayName || selected?.name || '')
    && bioDraft === (selectedProfile.bio ?? '') && phone === (selectedProfile.phone ?? '')
    && email === (selectedProfile.email ?? '') && photoPosition === (selectedProfile.photoPosition || '50% 50%')
    && zoom === (selectedProfile.photoZoom ?? 100)
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    setNameDraft(selectedProfile?.displayName || selected?.name || '')
    setBioDraft(selectedProfile?.bio ?? '')
    setPhone(selectedProfile?.phone ?? '')
    setEmail(selectedProfile?.email ?? '')
    const [px, py] = (selectedProfile?.photoPosition ?? '50% 50%').replace(/%/g, '').split(' ').map(Number)
    setPosX(Number.isFinite(px) ? px : 50)
    setPosY(Number.isFinite(py) ? py : 50)
    setZoom(selectedProfile?.photoZoom ?? 100)
    setPhotoFile(null)
    setPhotoPreview(null)
  }, [
    selectedId,
    selected?.name,
    selectedProfile?.displayName,
    selectedProfile?.bio,
    selectedProfile?.phone,
    selectedProfile?.email,
    selectedProfile?.photoPosition,
    selectedProfile?.photoZoom,
  ])

  function handlePhotoChange(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPhotoFile(file)
    setPhotoPreview(URL.createObjectURL(file))
  }

  async function handleSave() {
    if (!selected || saving || unchanged) return
    setSaving(true)
    setSaveError('')
    try {
      const photoUrl = photoFile
        ? await uploadClubPhoto(photoFile, 'excom-profiles', getAccount()?.clubId)
        : selectedProfile?.photoUrl ?? null
      const trimmedName = nameDraft.trim() || selected.name
      const profile = {
        photoUrl, photoPosition, photoZoom: zoom,
        displayName: trimmedName === selected.name ? null : trimmedName,
        bio: bioDraft, phone, email,
      }
      await upsertExcomProfile(selected.id, selected.name, { ...profile, clubId: getAccount()?.clubId })
      setProfiles((current) => ({ ...current, [selected.id]: profile }))
      setNameDraft(trimmedName)
      setPhotoFile(null)
      setPhotoPreview(null)
      refreshLog()
    } catch (failure) {
      setSaveError(failure.message)
    } finally {
      setSaving(false)
    }
  }

  const displayPhoto = photoPreview ?? selectedProfile?.photoUrl

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="rounded-3xl border border-accent/30 bg-white p-4 lg:col-span-1">
        <div className="max-h-[520px] space-y-1 overflow-y-auto">
          <p className="px-2 py-1.5 text-xs font-semibold uppercase tracking-wide text-ink/40">Current ExCom</p>
          {currentExcom.map((m) => {
            const displayName = profiles[m.id]?.displayName || m.name
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedId(m.id)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                  selectedId === m.id ? 'bg-primary/10' : 'hover:bg-cream'
                }`}
              >
                <Avatar name={displayName} size={28} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                  {displayName}
                </span>
                <span className="shrink-0 text-xs text-ink/40">{m.role}</span>
              </button>
            )
          })}
        </div>
      </div>

      {selected && (
        <div className="rounded-3xl border border-accent/30 bg-white p-6 lg:col-span-2">
          <div className="flex items-center gap-5">
            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-full bg-cream">
              {displayPhoto ? (
                <img
                  src={displayPhoto}
                  alt={selected.name}
                  className="h-full w-full object-cover"
                  style={{
                    objectPosition: `${posX}% ${posY}%`,
                    transform: `scale(${zoom / 100})`,
                    transformOrigin: `${posX}% ${posY}%`,
                  }}
                />
              ) : (
                <Avatar name={nameDraft || selected.name} size={80} />
              )}
            </div>
            <div>
              <p className="font-semibold text-ink">{nameDraft || selected.name}</p>
              <p className="text-sm text-ink/60">{selected.role}</p>
            </div>
          </div>

          <label className="mt-5 block text-xs font-medium text-ink/60">Name</label>
          <input
            type="text"
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            placeholder={selected.name}
            className="mt-1.5 w-full max-w-xs rounded-xl border border-accent/40 bg-cream px-3.5 py-2.5 text-sm text-ink placeholder:text-ink/40 focus:border-primary focus:outline-none"
          />
          <p className="mt-1 text-[11px] text-ink/40">
            Corrects how the name displays to members — the roster name stays "{selected.name}".
          </p>

          <label className="mt-5 flex w-fit cursor-pointer items-center gap-1.5 rounded-xl border border-primary px-4 py-2.5 text-sm font-semibold text-primary transition hover:bg-primary hover:text-cream">
            <ImagePlus size={15} />
            Choose profile photo
            <input type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
          </label>

          {displayPhoto && (
            <div className="mt-4 max-w-xs space-y-3">
              <p className="text-xs font-medium text-ink/60">
                Adjust the photo to fit the circle
              </p>
              <div>
                <label className="text-xs text-ink/50">Horizontal position</label>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={posX}
                  onChange={(e) => setPosX(Number(e.target.value))}
                  className="mt-1 w-full"
                />
              </div>
              <div>
                <label className="text-xs text-ink/50">Vertical position</label>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={posY}
                  onChange={(e) => setPosY(Number(e.target.value))}
                  className="mt-1 w-full"
                />
              </div>
              <div>
                <label className="text-xs text-ink/50">Zoom</label>
                <input
                  type="range"
                  min="100"
                  max="250"
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="mt-1 w-full"
                />
              </div>
            </div>
          )}

          <label className="mt-5 block text-xs font-medium text-ink/60">Bio / info</label>
          <textarea
            rows={4}
            value={bioDraft}
            onChange={(e) => setBioDraft(e.target.value)}
            placeholder={`A few lines about ${selected.name}...`}
            className="mt-1.5 w-full resize-none rounded-xl border border-accent/40 bg-cream px-3.5 py-2.5 text-sm text-ink placeholder:text-ink/40 focus:border-primary focus:outline-none"
          />

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-ink/60">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. +91 98765 43210"
                className="mt-1.5 w-full rounded-xl border border-accent/40 bg-cream px-3.5 py-2.5 text-sm text-ink placeholder:text-ink/40 focus:border-primary focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-ink/60">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="mt-1.5 w-full rounded-xl border border-accent/40 bg-cream px-3.5 py-2.5 text-sm text-ink placeholder:text-ink/40 focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <SaveButton
            type="button"
            onClick={handleSave}
            saving={saving} saved={unchanged}
            className="mt-5 flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-cream shadow-md shadow-primary/20 transition enabled:hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-40"
          >
            Save Profile
          </SaveButton>
          {saveError && <p role="alert" className="mt-2 text-sm text-red-700">{saveError}</p>}
        </div>
      )}
    </div>
  )
}

export default function PhotoUploadPage() {
  const [tab, setTab] = useState('club')
  const [log, setLog] = useState(() => getPhotoUploadLog())

  function refreshLog() {
    setLog(getPhotoUploadLog())
  }

  return (
    <MemberLayout>
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex items-center gap-2">
          <ImagePlus size={22} className="text-primary" />
          <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Photo Upload</h1>
        </div>
        <p className="mt-1 text-sm text-ink/60">
          Manage every photo the club shows — the public club page, meeting memories, and ExCom profiles.
        </p>

        <div className="mt-6 flex flex-wrap gap-2">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition ${
                tab === id
                  ? 'bg-primary text-cream'
                  : 'border border-accent/30 bg-white text-ink/70 hover:border-primary/50'
              }`}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </div>

        <div className="mt-6">
          {tab === 'club' && <ClubPageTab />}
          {tab === 'meeting' && <MeetingPhotosTab log={log} refreshLog={refreshLog} />}
          {tab === 'excom' && <ExcomProfilesTab refreshLog={refreshLog} />}
        </div>
      </div>
    </MemberLayout>
  )
}
