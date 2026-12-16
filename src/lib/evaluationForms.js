import { supabase } from './supabaseClient.js'
import { numberedRole } from './speakerPairs.js'

const bucket = () => supabase.storage.from('evaluation-forms')
const maxBytes = 6 * 1024 * 1024

function speakerFolder(meetingId, roleId) {
  const role = numberedRole(roleId)
  if (!role || !Number.isSafeInteger(meetingId) || meetingId < 1) {
    throw new Error('Reload Roles and choose the meeting again.')
  }
  return `${meetingId}/speaker-${role.number}`
}

export async function findEvaluationForm(meetingId, roleId) {
  const folder = speakerFolder(meetingId, roleId)
  const { data, error } = await bucket().list(folder, { limit: 1 })
  if (error) throw error
  return data?.[0] ? `${folder}/${data[0].name}` : null
}

export async function uploadEvaluationForm(meetingId, roleId, file) {
  if (!/[.]pdf$/i.test(file.name) || (file.type && file.type !== 'application/pdf')
    || await file.slice(0, 5).text() !== '%PDF-') {
    throw new Error('Choose a valid PDF of the evaluation form.')
  }
  if (file.size > maxBytes) throw new Error('Choose a PDF that is 6 MB or smaller.')

  const { data, error: sessionError } = await supabase.auth.getSession()
  const userId = data?.session?.user?.id
  if (sessionError || !userId) throw new Error('Sign in again before attaching the PDF.')

  const path = `${speakerFolder(meetingId, roleId)}/${userId}.pdf`
  const { error } = await bucket().upload(path, file, {
    contentType: 'application/pdf',
    upsert: true,
    cacheControl: '0',
  })
  if (error) throw new Error('The PDF could not be attached. Confirm that you are still assigned as the speaker, then try again.')
  return path
}

export async function downloadEvaluationForm(path, roleId) {
  const { data, error } = await bucket().download(path, {
    cacheNonce: crypto.randomUUID(),
  }, { cache: 'no-store' })
  if (error) throw error

  const url = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = url
  link.download = `speaker-${numberedRole(roleId).number}-evaluation-form.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
