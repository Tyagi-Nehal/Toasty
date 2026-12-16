import { useId } from 'react'

export default function ExplainedButton({ reason, wrapperClass = '', children, ...props }) {
  const reasonId = useId()
  return (
    <div className={wrapperClass}>
      <button type="button" {...props} disabled={Boolean(reason)} aria-describedby={reason ? reasonId : undefined}>
        {children}
      </button>
      {reason && <p id={reasonId} className="mt-1.5 max-w-52 text-xs font-medium leading-snug text-red-800">{reason}</p>}
    </div>
  )
}
