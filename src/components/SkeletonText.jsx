export default function SkeletonText({ children = '\u00a0', className = '' }) {
  return (
    <span aria-hidden="true" className={`relative inline-block max-w-full ${className}`}>
      <span className="invisible">{children}</span>
      <span className="skeleton-shimmer absolute inset-x-0 inset-y-[20%] rounded" />
    </span>
  )
}
