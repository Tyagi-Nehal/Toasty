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

function MeetingCardPlaceholder() {
  return <div className="mt-4 rounded-2xl border border-accent/25 bg-white p-4">
    <div className="skeleton-shimmer h-6 w-28 rounded" />
    <div className="skeleton-shimmer mt-1 h-5 w-48 max-w-full rounded" />
    <div className="mt-4 space-y-2 rounded-xl bg-cream p-4">
      <div className="skeleton-shimmer h-5 w-40 max-w-full rounded" />
      <div className="skeleton-shimmer h-9 w-28 rounded-full" />
    </div>
    <div className="skeleton-shimmer mt-4 h-5 w-24 rounded" />
  </div>
}

export default function LoadingSkeleton({ label = 'Loading meetings', compact = false, layout = 'cards', width = 'max-w-6xl', spacing, children }) {
  return (
    <div role="status" className={compact ? (spacing ?? 'mt-4') : `mx-auto ${width} px-4 py-8 sm:px-6 sm:py-10`}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="space-y-5">
        {children ?? <>
          {!compact && <div className="space-y-3"><div className="skeleton-shimmer h-8 w-52 rounded-lg" /><Bars widths={['35%']} /></div>}
          {['agenda', 'role-board', 'meeting-table', 'minutes'].includes(layout) && !compact && (
            <div className="space-y-2"><Bars widths={['6rem']} /><div className="skeleton-shimmer h-10 w-full max-w-md rounded-lg" /></div>
          )}
          {['agenda', 'form'].includes(layout) && <Fields count={layout === 'agenda' ? 6 : 4} />}
          {['agenda', 'table', 'meeting-table'].includes(layout) && <TableRows />}
          {layout === 'role-board' && <>
            <div className="space-y-4 rounded-3xl bg-white p-6"><Bars widths={['33%', '52%', '85%']} /></div>
            <div className="grid gap-5 lg:grid-cols-[2fr_1fr]"><TableRows /><Fields count={2} /></div>
          </>}
          {layout === 'minutes' && [0, 1, 2].map((section) => (
            <div key={section} className="space-y-4 rounded-3xl border border-accent/25 bg-white p-5">
              <Bars widths={['28%']} />
              <div className="grid grid-cols-2 gap-4"><Bars widths={['65%', '58%']} /></div>
            </div>
          ))}
          {layout === 'awards' && [0, 1].map((month) => (
            <div key={month} className="space-y-3 rounded-3xl border border-accent/25 bg-white p-5">
              <Bars widths={['25%']} />
              <div className="grid gap-3 sm:grid-cols-2">
                {[0, 1].map((award) => <div key={award} className="space-y-2 rounded-xl bg-cream p-3"><Bars widths={['70%', '45%']} /></div>)}
              </div>
            </div>
          ))}
          {['photos', 'card-grid'].includes(layout) && <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((card) => (
              <div key={card} className="overflow-hidden rounded-3xl border border-accent/25 bg-white">
                {layout === 'photos' && <div className="skeleton-shimmer aspect-video" />}
                {layout === 'photos' ? <div className="p-5">
                  <div className="skeleton-shimmer h-6 w-4/5 rounded" />
                  <div className="skeleton-shimmer h-5 w-1/2 rounded" />
                  <div className="skeleton-shimmer mt-4 h-10 rounded-xl" />
                  <div className="mt-4 border-t border-accent/20 pt-4"><div className="skeleton-shimmer h-4 w-28 rounded" /></div>
                </div> : <div className="space-y-3 p-5"><Bars widths={['55%', '38%']} /></div>}
              </div>
            ))}
          </div>}
          {layout === 'dashboard' && <div className="mt-8 grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <div className="space-y-3 rounded-3xl border border-accent/30 bg-white p-6"><Bars widths={['35%', '20%', '55%']} /></div>
              <div className="rounded-3xl border border-accent/30 bg-white p-6"><div className="skeleton-shimmer h-5 w-36 rounded" /><MeetingCardPlaceholder /></div>
            </div>
            <div className="space-y-4 rounded-3xl border border-accent/30 bg-white p-6"><Bars widths={['60%', '85%', '75%', '85%']} /></div>
          </div>}
          {layout === 'upcoming-meetings' && <MeetingCardPlaceholder />}
          {layout === 'cards' && (
            <div className="space-y-3">
              {[0, 1, 2].map((index) => (
                <div key={index} className="space-y-3 rounded-2xl border border-accent/25 bg-white p-4">
                  <Bars widths={['40%', '65%']} />
                </div>
              ))}
            </div>
          )}
        </>}
      </div>
    </div>
  )
}
