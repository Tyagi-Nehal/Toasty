export default function RegistrationSubmit({ submitting, error }) {
  return (
    <div className="sticky bottom-0 z-10 rounded-xl border border-accent/25 bg-white p-3 shadow-sm">
      {error && <p role="alert" className="mb-2 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={submitting}
        className="w-full rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-cream transition hover:bg-primary-dark disabled:opacity-60">
        {submitting ? 'Submitting for review…' : 'Submit for review'}
      </button>
    </div>
  )
}
