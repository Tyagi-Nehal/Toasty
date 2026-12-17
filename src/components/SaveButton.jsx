import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'

export default function SaveButton({
  children = 'Save', saved = false, saving = false, disabled = false,
  className = '', type = 'submit', ...props
}) {
  const wasSaving = useRef(false)
  const [pulse, setPulse] = useState(false)

  useEffect(() => {
    if (saved && wasSaving.current && !saving) setPulse(true)
    if (!saved || saving) setPulse(false)
    wasSaving.current = saving
  }, [saved, saving])

  return (
    <button {...props} type={type} aria-busy={saving || undefined}
      disabled={disabled || saving || saved}
      data-saved={saved && !saving || undefined}
      className={`${className} inline-flex items-center justify-center data-[saved]:opacity-100 ${pulse ? 'motion-safe:animate-[save-confirmation_450ms_ease-out]' : ''}`}
      onAnimationEnd={() => setPulse(false)}>
      <span className="grid place-items-center">
        <span aria-hidden="true" className="invisible col-start-1 row-start-1">{children}</span>
        <span aria-hidden="true" className="invisible col-start-1 row-start-1 pl-6">Saved</span>
        <span className="col-start-1 row-start-1 inline-flex items-center gap-2">
          {saved && !saving ? <><Check size={16} aria-hidden="true" />Saved</> : saving ? 'Saving…' : children}
        </span>
      </span>
    </button>
  )
}
