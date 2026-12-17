import { useId } from 'react'
import { ChevronDown } from 'lucide-react'
import { getRoleGuide } from '../data/roleGuides.js'
import SkeletonText from './SkeletonText.jsx'

export default function MeetingRoleGuide({ roles, loading = false }) {
  const headingId = useId()
  if (!roles.length) return null

  const content = (value) => loading ? <SkeletonText>{value}</SkeletonText> : value

  return (
    <section aria-labelledby={headingId} aria-hidden={loading || undefined} inert={loading}
      className="mt-6 rounded-3xl border border-primary/30 bg-white p-5">
      <h2 id={headingId} className="text-lg font-bold text-ink">{content('What your role expects')}</h2>
      <div className="mt-3 space-y-3">
        {roles.map(({ id, name }, index) => {
          const guide = getRoleGuide(id)
          return (
            <details key={id} open={index === 0} className="group rounded-2xl border border-accent/30 bg-cream">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 font-semibold text-ink focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
                {content(name)}
                <ChevronDown aria-hidden="true" size={18} className="shrink-0 text-primary motion-safe:transition-transform group-open:rotate-180" />
              </summary>
              <div className="space-y-4 border-t border-accent/20 px-4 pb-4 pt-3 text-sm leading-relaxed text-ink/70">
                <p>{content(guide.objective)}</p>
                {guide.steps.map(({ title, items }) => (
                  <div key={title}>
                    <h3 className="font-semibold text-ink">{content(title)}</h3>
                    <ul className="mt-1 list-disc space-y-2 pl-5">
                      {items.map((item) => <li key={item}>{content(item)}</li>)}
                    </ul>
                  </div>
                ))}
                {guide.sources && (
                  <ul aria-label="Official Toastmasters references" className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
                    {guide.sources.map(({ label, url }) => (
                      <li key={url}>{loading ? content(label) : (
                        <a href={url} target="_blank" rel="noreferrer" className="font-semibold text-primary underline underline-offset-2">{label}</a>
                      )}</li>
                    ))}
                  </ul>
                )}
              </div>
            </details>
          )
        })}
      </div>
    </section>
  )
}
