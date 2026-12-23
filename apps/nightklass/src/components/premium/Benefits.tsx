import Link from 'next/link'
import { Icon, type IconName } from '@/components/product/Icon'
import { limitText, visibleLimits, voiceMinutes, type Access, type Catalogue, type Limits, type Plans } from './premium'

interface Benefit {
  icon: IconName
  title: string
  body: string
}

/** Only what the current Premium plan really gives; the owner can switch any of these off. */
function benefits(plans: Plans): Benefit[] {
  const premium = plans.benefits
  const list: Benefit[] = []
  const free = plans.freeBenefits?.courses
  if (typeof free === 'number' && (premium?.courses === null || (premium?.courses ?? 0) > free))
    list.push({
      icon: 'book',
      title: premium?.courses === null ? 'Add every course you take' : `Add up to ${premium?.courses} courses`,
      body: `Free covers ${free}. Premium has room for the rest of your semester, electives and carryovers too.`,
    })
  if (premium?.voiceChars !== 0)
    list.push({
      icon: 'speaker',
      title: 'Listen in a Nigerian voice',
      body: 'Hear lessons read the way you’re used to hearing English. Good for tired eyes, cooking or the bus.',
    })
  const perLesson = premium?.diagramsPerLesson
  const more = (key: string) =>
    premium?.[key] !== undefined &&
    plans.freeBenefits?.[key] !== undefined &&
    (premium[key] === null || premium[key]! > (plans.freeBenefits[key] ?? Infinity))
  if (more('diagramsPerLesson') || more('explainers'))
    list.push({
      icon: 'play',
      title: 'Watch it explained',
      body: `Animated diagrams that build up while a voice explains them${perLesson && perLesson > 1 ? `, up to ${perLesson} in a new lesson` : ''}. Stuck on one part? Ask to see it drawn.`,
    })
  else if (premium?.visuals !== 0)
    list.push({
      icon: 'image',
      title: 'See it, not just read it',
      body: 'New lessons can come with pictures made for that exact topic.',
    })
  if (plans.aiMultiplier)
    list.push({
      icon: 'chat',
      title: `Up to ${plans.aiMultiplier}× more AI help a day`,
      body: 'More lessons, quizzes, flashcards and questions before you reach the daily limit.',
    })
  return list
}

export function BenefitCards({ plans }: { plans: Plans }) {
  const list = benefits(plans)
  if (!list.length) return null
  return (
    <section aria-labelledby="why-premium">
      <h2 id="why-premium" className="text-xl font-semibold">
        What you get
      </h2>
      <ul className={`mt-4 grid gap-4 sm:grid-cols-2 ${list.length === 3 ? 'lg:grid-cols-3' : list.length > 3 ? 'lg:grid-cols-4' : ''}`}>
        {list.map((b) => (
          <li key={b.title} className="card flex gap-4 p-5 sm:block">
            <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-violet-100 text-violet-700">
              <Icon name={b.icon} />
            </span>
            <div className="sm:mt-4">
              <h3 className="font-semibold text-slate-900">{b.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{b.body}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function comparisonRows(plans: Plans, catalogue: Catalogue) {
  const { freeBenefits: free, benefits: premium } = plans
  if (!free || !premium) return []
  const rows: { label: string; free: string; premium: string }[] = []
  if (free.courses !== undefined && free.courses !== premium.courses)
    rows.push({
      label: 'Courses you can add',
      free: limitText('courses', free.courses, catalogue),
      premium: limitText('courses', premium.courses ?? null, catalogue),
    })
  if (free.voiceChars !== premium.voiceChars)
    rows.push({ label: 'Nigerian voice', free: voiceMinutes(free.voiceChars), premium: voiceMinutes(premium.voiceChars) })
  if (free.explainers !== undefined && free.explainers !== premium.explainers)
    rows.push({
      label: '“Explain this visually”',
      free: limitText('explainers', free.explainers, catalogue),
      premium: limitText('explainers', premium.explainers ?? null, catalogue),
    })
  if (free.visuals !== premium.visuals)
    rows.push({
      label: 'New lesson pictures',
      free: free.visuals === 0 ? 'Not included' : limitText('visuals', free.visuals ?? null, catalogue),
      premium: premium.visuals === null ? 'Included' : limitText('visuals', premium.visuals ?? null, catalogue),
    })
  if (plans.aiMultiplier)
    rows.push({ label: 'Daily AI help', free: 'Standard', premium: `Up to ${plans.aiMultiplier}× more` })
  for (const [key, limit] of visibleLimits(premium)) {
    if (['courses', 'voiceChars', 'visuals', 'explainers'].includes(key) || free[key] === undefined || free[key] === limit) continue
    rows.push({
      label: catalogue[key]?.label ?? key,
      free: limitText(key, free[key]!, catalogue),
      premium: limitText(key, limit, catalogue),
    })
  }
  return rows
}

export function Comparison({ plans, catalogue }: { plans: Plans; catalogue: Catalogue }) {
  const rows = comparisonRows(plans, catalogue)
  if (!rows.length) return null
  return (
    <section aria-labelledby="compare">
      <h2 id="compare" className="text-xl font-semibold">
        Free and Premium, side by side
      </h2>
      <div className="card mt-4 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-slate-600">
              <th scope="col" className="p-3 font-medium sm:px-5">
                <span className="sr-only">Feature</span>
              </th>
              <th scope="col" className="p-3 font-medium sm:px-5">
                Free
              </th>
              <th scope="col" className="bg-violet-50 p-3 font-semibold text-violet-700 sm:px-5">
                Premium
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-b border-slate-100 last:border-0">
                <th scope="row" className="p-3 font-medium text-slate-800 sm:px-5">
                  {row.label}
                </th>
                <td className="p-3 text-slate-600 sm:px-5">{row.free}</td>
                <td className="bg-violet-50 p-3 font-medium text-slate-900 sm:px-5">{row.premium}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Everyone can listen to lessons free in their phone’s own voice, with or without Premium.
      </p>
    </section>
  )
}

/** What a member has left, so Premium feels used rather than forgotten. */
export function MemberUsage({ access, plans }: { access: Access; plans: Plans }) {
  const voice = access.limits.voiceChars
  const used = access.used.voiceChars ?? 0
  const left = voice ? Math.max(0, voice - used) : 0
  const minutesLeft = Math.floor(left / 1000)
  return (
    <section aria-labelledby="your-premium">
      <h2 id="your-premium" className="text-xl font-semibold">
        Your Premium this month
      </h2>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {access.limits.courses !== undefined && (
          <li className="card flex flex-col p-5">
            <Icon name="book" className="h-6 w-6 text-violet-700" />
            <h3 className="mt-3 font-semibold text-slate-900">
              {access.limits.courses === null ? 'Unlimited courses' : `Up to ${access.limits.courses} courses`}
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              You have {access.used.courses ?? 0} so far. Add the ones you’ve been putting off.
            </p>
            <Link href="/courses/new" className="mt-auto pt-4 text-sm font-semibold text-violet-700 hover:underline">
              Add a course
            </Link>
          </li>
        )}
        {voice !== 0 && voice !== undefined && (
          <li className="card flex flex-col p-5">
            <Icon name="speaker" className="h-6 w-6 text-violet-700" />
            <h3 className="mt-3 font-semibold text-slate-900">Nigerian voice</h3>
            {voice === null ? (
              <p className="mt-1 text-sm text-slate-600">Unlimited listening</p>
            ) : (
              <>
                <p className="mt-1 text-sm text-slate-600">
                  {left === 0
                    ? 'All used for this month. Your phone’s voice still works, and this resets next month.'
                    : minutesLeft < 1
                      ? 'Less than a minute left this month'
                      : `About ${minutesLeft} minute${minutesLeft === 1 ? '' : 's'} left this month`}
                </p>
                <div
                  role="progressbar"
                  aria-label="Nigerian voice used this month"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(100, Math.round((used / voice) * 100))}
                  className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"
                >
                  <div className="h-full rounded-full bg-violet-600" style={{ width: `${Math.min(100, (used / voice) * 100)}%` }} />
                </div>
              </>
            )}
            <Link href="/courses" className="mt-auto pt-4 text-sm font-semibold text-violet-700 hover:underline">
              Pick a lesson to hear
            </Link>
          </li>
        )}
        {access.limits.explainers ? (
          <li className="card flex flex-col p-5">
            <Icon name="play" className="h-6 w-6 text-violet-700" />
            <h3 className="mt-3 font-semibold text-slate-900">Explained visually</h3>
            <p className="mt-1 text-sm text-slate-600">
              {Math.max(0, access.limits.explainers - (access.used.explainers ?? 0))} left today. In any lesson, tap
              “Explain this visually” on the part you’re stuck on.
            </p>
            <Link href="/courses" className="mt-auto pt-4 text-sm font-semibold text-violet-700 hover:underline">
              Open a lesson
            </Link>
          </li>
        ) : access.limits.visuals !== 0 && (
          <li className="card flex flex-col p-5">
            <Icon name="image" className="h-6 w-6 text-violet-700" />
            <h3 className="mt-3 font-semibold text-slate-900">Lesson pictures</h3>
            <p className="mt-1 text-sm text-slate-600">
              Added to new lessons when a picture helps. For an older lesson, generate a new version.
            </p>
            <Link href="/courses" className="mt-auto pt-4 text-sm font-semibold text-violet-700 hover:underline">
              Open your courses
            </Link>
          </li>
        )}
        {!!plans.aiMultiplier && (
          <li className="card flex flex-col p-5">
            <Icon name="chat" className="h-6 w-6 text-violet-700" />
            <h3 className="mt-3 font-semibold text-slate-900">Up to {plans.aiMultiplier}× more AI help</h3>
            <p className="mt-1 text-sm text-slate-600">
              Ask the follow-up question, and take the extra quiz. Your allowance resets every day.
            </p>
            <Link href="/weak-topics" className="mt-auto pt-4 text-sm font-semibold text-violet-700 hover:underline">
              Work on a weak topic
            </Link>
          </li>
        )}
      </ul>
    </section>
  )
}
