export default function RegistrationProgress({ step, submitted = false }) {
  const labels = ['President verification', 'Club registration']
  return (
    <div className="mb-6">
      <p className="text-sm font-semibold text-ink" id="club-registration-progress">
        {submitted ? `${labels[step - 1]} submitted` : `Step ${step} of 2 · ${labels[step - 1]}`}
      </p>
      <progress aria-labelledby="club-registration-progress" value={submitted ? step : step - 1} max={2}
        className="mt-2 h-2 w-full overflow-hidden rounded-full accent-primary" />
    </div>
  )
}
