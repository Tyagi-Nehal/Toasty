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

async function validateEvaluationPdf(file) {
  if (!/[.]pdf$/i.test(file.name) || (file.type && file.type !== 'application/pdf')
    || await file.slice(0, 5).text() !== '%PDF-') {
    throw new Error('Choose a valid PDF of the evaluation form.')
  }
  if (file.size > maxBytes) throw new Error('Choose a PDF that is 6 MB or smaller.')
}

export async function uploadEvaluationForm(meetingId, roleId, file) {
  await validateEvaluationPdf(file)
  const { data, error: sessionError } = await supabase.auth.getSession()
  const userId = data?.session?.user?.id
  if (sessionError || !userId) throw new Error('Sign in again before attaching the PDF.')

  const path = `${speakerFolder(meetingId, roleId)}/${userId}.pdf`
  const { error } = await uploadPdf(path, file)
  if (error) throw uploadError(error, 'speaker')
  return path
}

function uploadPdf(path, file) {
  return bucket().upload(path, file.slice(0, file.size, 'application/pdf'), {
    contentType: 'application/pdf',
    upsert: true,
    cacheControl: '0',
  })
}

function uploadError(error, role) {
  const status = String(error.statusCode ?? error.status)
  if (status === '401') return new Error('Sign in again before uploading the PDF.')
  if (status === '413') return new Error('Choose a PDF that is 6 MB or smaller.')
  if (status === '415') return new Error('Save or export the evaluation as a PDF, then upload it again.')
  if (status === '403' || /row.level security/i.test(error.message)) {
    return new Error(`Upload access was denied. Reload Roles and confirm you’re still the assigned ${role} for this meeting.`)
  }
  return new Error('Storage couldn’t save the PDF. Check your connection and try again.')
}

export async function getCompletedEvaluationForm(meetingId, roleId) {
  const { data, error } = await supabase.rpc('get_completed_evaluation_form', {
    p_meeting_id: meetingId, p_role_id: roleId,
  })
  if (error) throw error
  return data?.[0] ?? null
}

export async function uploadCompletedEvaluationForm(path, file) {
  await validateEvaluationPdf(file)
  const { error } = await uploadPdf(path, file)
  if (error) throw uploadError(error, 'evaluator')
}

export async function downloadEvaluationForm(path, roleId) {
  const { data, error } = await bucket().download(path, {
    cacheNonce: crypto.randomUUID(),
  }, { cache: 'no-store' })
  if (error) throw error

  const url = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = url
  const label = path.startsWith('completed/') ? 'completed-evaluation' : 'evaluation-form'
  link.download = `speaker-${numberedRole(roleId).number}-${label}.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
