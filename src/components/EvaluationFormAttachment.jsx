import { useEffect, useId, useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import SkeletonText from './SkeletonText.jsx'
import { downloadEvaluationForm, findEvaluationForm, uploadEvaluationForm } from '../lib/evaluationForms.js'

const actionClass = 'inline-flex min-h-9 items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-cream transition enabled:hover:bg-primary-dark disabled:opacity-50'

export default function EvaluationFormAttachment({ meetingId, roleId }) {
  const speaker = roleId.startsWith('speaker-')
  const statusId = useId()
  const fileInput = useRef(null)
  const request = useRef(0)
  const [path, setPath] = useState(undefined)
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true
    async function refresh() {
      const current = ++request.current
      try {
        const file = await findEvaluationForm(meetingId, roleId)
        if (active && current === request.current) {
          setPath(file)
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

  async function attach(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      const uploaded = await uploadEvaluationForm(meetingId, roleId, file)
      request.current += 1
      setPath(uploaded)
      setLoadError(false)
      setSuccess('Evaluation PDF attached.')
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  async function download() {
    setBusy(true)
    setError('')
    try {
      await downloadEvaluationForm(path, roleId)
    } catch {
      setError('The PDF could not be downloaded. Refresh Roles to check whether the file is still available.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Evaluation form" className="mt-4 border-t border-accent/20 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h3 className="font-semibold text-ink">Evaluation form</h3>
          <p id={statusId} className="mt-1 text-sm text-ink/70">
            {speaker ? 'Find the evaluation form for your project and attach the PDF for your evaluator.'
              : loadError ? 'Could not check for an evaluation form. Refresh Roles to try again.'
              : path === undefined ? <><span className="sr-only" role="status">Checking for an attached evaluation form</span><SkeletonText>Checking for an attached evaluation form</SkeletonText></>
              : path ? 'The speaker has attached the evaluation form.'
              : 'The speaker hasn’t attached the evaluation form yet.'}
          </p>
        </div>
        {speaker && (
          <>
            <input ref={fileInput} type="file" accept="application/pdf,.pdf" className="hidden" onChange={attach} />
            <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className={actionClass}>
              <Upload size={16} aria-hidden="true" />
              {busy ? 'Attaching PDF…' : path ? 'Replace PDF' : 'Attach PDF'}
            </button>
          </>
        )}
        {!speaker && <button type="button" disabled={busy || !path || loadError} aria-describedby={statusId} onClick={download} className={actionClass}>
          <Download size={16} aria-hidden="true" />
          {busy ? 'Downloading…' : 'Download Evaluation Form'}
        </button>}
      </div>
      {speaker && <p className="mt-1 text-xs text-ink/60">
        {success || (loadError ? 'Could not check the attachment. Refresh Roles to confirm the current file.'
          : path ? 'PDF attached. Your assigned evaluator can download it.' : 'PDF only, up to 6 MB.')}
      </p>}
      {success && <span className="sr-only" role="status">{success}</span>}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </section>
  )
}
