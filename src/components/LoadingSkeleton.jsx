function Bars({ widths }) {
  return widths.map((width, index) => <div key={index} style={{ width }} className="skeleton-shimmer h-4 rounded" />)
}

function TableRows() {
  return (
    <div className="overflow-hidden rounded-2xl border border-accent/25 bg-white">
      {[0, 1, 2, 3, 4].map((row) => (
        <div key={row} className="grid grid-cols-[2fr_1fr_1fr] gap-4 border-b border-accent/20 px-4 py-4 last:border-b-0">
          <Bars widths={['85%', '65%', '80%']} />
        </div>
      ))}
    </div>
  )
}

function Fields({ count = 4 }) {
  return (
    <div className="grid gap-4 rounded-3xl border border-accent/25 bg-white p-6 sm:grid-cols-2">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="space-y-2">
          <div className="skeleton-shimmer h-3 w-24 rounded" />
          <div className="skeleton-shimmer h-10 rounded-lg" />
        </div>
      ))}
    </div>
  )
}

export default function LoadingSkeleton({ label = 'Loading meetings', compact = false, layout = 'cards' }) {
  return (
    <div role="status" className={compact ? 'mt-4' : 'mx-auto max-w-6xl px-4 py-8 sm:px-6'}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="space-y-5">
        {!compact && <div className="space-y-3"><div className="skeleton-shimmer h-8 w-52 rounded-lg" /><Bars widths={['35%']} /></div>}
        {['agenda', 'role-board', 'meeting-table'].includes(layout) && !compact && (
          <div className="space-y-2"><Bars widths={['6rem']} /><div className="skeleton-shimmer h-10 w-full max-w-md rounded-lg" /></div>
        )}
        {['agenda', 'form'].includes(layout) && <Fields count={layout === 'agenda' ? 6 : 4} />}
        {['agenda', 'table', 'meeting-table'].includes(layout) && <TableRows />}
        {layout === 'role-board' && <>
          <div className="space-y-4 rounded-3xl bg-white p-6"><Bars widths={['33%', '52%', '85%']} /></div>
          <div className="grid gap-5 lg:grid-cols-[2fr_1fr]"><TableRows /><Fields count={2} /></div>
        </>}
        {layout === 'photos' && <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {[0, 1, 2].map((photo) => <div key={photo} className="skeleton-shimmer aspect-square rounded-xl" />)}
        </div>}
        {layout === 'cards' && (
          <div className="space-y-3">
            {[0, 1, 2].map((index) => (
              <div key={index} className="space-y-3 rounded-2xl border border-accent/25 bg-white p-4">
                <Bars widths={['40%', '65%']} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
