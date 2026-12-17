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
      className={`${className} relative inline-flex items-center justify-center text-center data-[saved]:opacity-100 ${pulse ? 'motion-safe:animate-[save-confirmation_450ms_ease-out]' : ''}`}
      onAnimationEnd={() => setPulse(false)}>
      {saved && !saving && <Check size={16} aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2" />}
      <span className="grid place-items-center">
        <span aria-hidden="true" className="invisible col-start-1 row-start-1">{children}</span>
        <span aria-hidden="true" className="invisible col-start-1 row-start-1 px-6">Saved</span>
        <span className="col-start-1 row-start-1">
          {saved && !saving ? 'Saved' : saving ? 'Saving…' : children}
        </span>
      </span>
    </button>
  )
}
