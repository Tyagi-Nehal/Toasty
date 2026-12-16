export default function LoadingSkeleton({ label = 'Loading meetings', compact = false }) {
  return (
    <div role="status" className={compact ? 'mt-4' : 'mx-auto max-w-6xl px-4 py-8 sm:px-6'}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">
        {!compact && <div className="skeleton-shimmer mb-6 h-8 w-48 max-w-full rounded-lg" />}
        <div className="space-y-3">
          {[0, 1, 2].map((index) => (
            <div key={index} className="rounded-2xl border border-accent/25 bg-white p-4">
              <div className="skeleton-shimmer h-5 w-40 max-w-full rounded" />
              <div className="skeleton-shimmer mt-3 h-4 w-64 max-w-full rounded" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
