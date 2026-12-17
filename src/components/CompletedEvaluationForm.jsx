import { useEffect, useId, useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import SkeletonText from './SkeletonText.jsx'
import {
  downloadEvaluationForm,
  getCompletedEvaluationForm,
  uploadCompletedEvaluationForm,
} from '../lib/evaluationForms.js'

const buttonClass = 'inline-flex min-h-9 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition disabled:opacity-50'
const downloadClass = `${buttonClass} border border-primary text-primary enabled:hover:bg-primary/10`

export function CompletedEvaluationDownload({ path, roleId }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function download() {
    setBusy(true)
    setError('')
    try {
      await downloadEvaluationForm(path, roleId)
    } catch {
      setError('Could not download the evaluation. Reload this page to check whether it’s still available.')
    } finally {
      setBusy(false)
    }
  }
  return <div>
    <button type="button" disabled={busy} onClick={download} className={downloadClass}>
      <Download size={16} aria-hidden="true" />
      {busy ? 'Downloading…' : 'Download completed evaluation'}
    </button>
    {error && <p role="alert" className="mt-1 text-sm text-red-700">{error}</p>}
  </div>
}

export default function CompletedEvaluationForm({ meetingId, roleId }) {
  const evaluator = roleId.startsWith('evaluator-')
  const statusId = useId()
  const fileInput = useRef(null)
  const request = useRef(0)
  const [form, setForm] = useState(undefined)
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function refresh() {
      const current = ++request.current
      try {
        const result = await getCompletedEvaluationForm(meetingId, roleId)
        if (active && current === request.current) {
          setForm(result)
          setLoadError(false)
        }
      } catch {
        if (active && current === request.current) setLoadError(true)
      }
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
    }
  }, [meetingId, roleId])

  async function submit(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !form) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await uploadCompletedEvaluationForm(form.object_path, file)
      request.current += 1
      setForm({ ...form, uploaded: true })
      setLoadError(false)
      setMessage('Evaluation submitted. The speaker can download it.')
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  let status
  if (loadError) status = 'Could not check the completed evaluation. Reload Roles to try again.'
  else if (form === undefined) status = <SkeletonText>Checking for a completed evaluation</SkeletonText>
  else if (message) status = message
  else if (form?.uploaded) status = evaluator ? 'The speaker can download your evaluation.' : 'Your evaluator submitted a completed PDF.'
  else if (!evaluator) status = 'Your evaluator hasn’t submitted a completed evaluation yet.'
  else if (form) status = 'Attach the filled evaluation as a PDF, up to 6 MB.'
  else status = 'A paired speaker needs to be assigned and signed in to Toasty before you can submit.'

  return <section aria-label="Completed evaluation" className="mt-4 border-t border-accent/20 pt-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="font-semibold text-ink">Completed evaluation</h3>
        <p id={statusId} role="status" className="mt-1 text-sm text-ink/70">{status}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {evaluator && <>
          <input ref={fileInput} type="file" accept="application/pdf,.pdf" className="hidden" onChange={submit} />
          <button type="button" disabled={!form || loadError || busy} aria-describedby={statusId}
            className={`${buttonClass} bg-primary text-cream enabled:hover:bg-primary-dark`}
            onClick={() => fileInput.current?.click()}>
            <Upload size={16} aria-hidden="true" />
            {busy ? 'Submitting…' : form?.uploaded ? 'Replace completed PDF' : 'Submit completed PDF'}
          </button>
        </>}
        {!loadError && form?.uploaded && <CompletedEvaluationDownload path={form.object_path} roleId={roleId} />}
      </div>
    </div>
    {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
  </section>
}
