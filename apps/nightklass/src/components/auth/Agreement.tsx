/** The one agreement every new learner makes, however they sign up. */
export function Agreement() {
  return (
    <label className="flex items-start gap-3 text-sm text-slate-600">
      <input type="checkbox" required className="mt-1" name="privacy" />
      <span>
        I agree to the{' '}
        <a href="/terms" target="_blank" className="font-medium text-violet-700 underline">
          terms of use
        </a>{' '}
        and have read the{' '}
        <a href="/privacy" target="_blank" className="font-medium text-violet-700 underline">
          privacy notice
        </a>
        , including how AI features use my notes and answers. If I am under 18, a parent or guardian
        has agreed to me using Nightklass.
      </span>
    </label>
  )
}
