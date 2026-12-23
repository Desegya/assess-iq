import Link from 'next/link'
import { Icon } from '@/components/product/Icon'
import { date, daysLeft, perDay, type Plan } from './premium'

/** Always night-coloured, in light mode too: this is the brand at its boldest. */
function Night({ children }: { children: React.ReactNode }) {
  return (
    <header className="relative overflow-hidden rounded-[28px] bg-[linear-gradient(135deg,#1b1330_0%,#3a2170_55%,#7545cf_100%)] p-6 text-[#f7f2ff] sm:p-10">
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-70 [mask-image:linear-gradient(to_left,black,transparent_45%)] [background-image:radial-gradient(#ffffff_1px,transparent_1.4px),radial-gradient(#d9c7ff_1px,transparent_1.2px)] [background-position:0_0,37px_53px] [background-size:97px_89px,131px_117px]"
      />
      <div className="relative">{children}</div>
    </header>
  )
}

const Eyebrow = ({ children }: { children: React.ReactNode }) => (
  <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-[.14em] text-[#d9c7ff]">
    <Icon name="moon" className="h-4 w-4" />
    {children}
  </p>
)

const WAVE = [10, 18, 28, 16, 34, 22, 40, 26, 14, 30, 20, 36, 24, 12, 26, 18, 32, 16, 22, 10]

/** A picture of what they get: a lesson being read aloud, with its own diagram. */
function LessonPreview({ voice, pictures }: { voice: boolean; pictures: boolean }) {
  if (!voice && !pictures) return null
  return (
    <div aria-hidden="true" className="hidden rounded-2xl border border-[#ffffff2e] bg-[#ffffff14] p-5 lg:block">
      <p className="text-xs text-[#d9c7ff]">Tonight’s lesson</p>
      <p className="mt-1 font-semibold">How memory is formed</p>
      {pictures && (
        <div className="mt-4 flex items-center justify-between rounded-xl bg-[#ffffff14] px-4 py-5 text-[11px]">
          {['Notice', 'Practise', 'Remember'].map((label, i) => (
            <span key={label} className="flex items-center gap-2">
              {i > 0 && <Icon name="arrow" className="h-3 w-3 text-[#d9c7ff]" />}
              <span className="rounded-lg bg-[#ffffff24] px-2 py-1.5">{label}</span>
            </span>
          ))}
        </div>
      )}
      {voice && (
        <div className="mt-4 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ffffff] text-[#5b2fb8]">
            <Icon name="speaker" />
          </span>
          <span className="flex h-10 flex-1 items-center gap-[3px]">
            {WAVE.map((height, i) => (
              <span
                key={i}
                style={{ height }}
                className={`w-1 rounded-full ${i < 9 ? 'bg-[#ffffff]' : 'bg-[#ffffff59]'}`}
              />
            ))}
          </span>
        </div>
      )}
    </div>
  )
}

export function SellHero({
  cheapest,
  ended,
  voice,
  pictures,
}: {
  cheapest?: Plan
  ended: boolean
  voice: boolean
  pictures: boolean
}) {
  return (
    <Night>
      <div className="grid items-center gap-8 lg:grid-cols-[1.25fr_1fr]">
        <div>
          <Eyebrow>{ended ? 'Your Premium has ended' : 'NightKlass Premium'}</Eyebrow>
          <h1 className="mt-4">{ended ? 'Pick up where you left off.' : 'Get more out of every night you study.'}</h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-[#e8dcff]">
            {voice
              ? 'Rest your eyes and listen to your lessons, see the hard parts drawn out, and keep asking until it makes sense.'
              : 'More help with the hard parts, whenever you sit down to study.'}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
            <a
              href="#passes"
              className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-[#ffffff] px-6 text-sm font-semibold text-[#4a2399] hover:bg-[#f0e7ff]"
            >
              Choose your pass <Icon name="arrow" className="h-4 w-4" />
            </a>
            {cheapest && (
              <p className="text-sm text-[#e8dcff]">
                From about <strong className="text-[#ffffff]">{perDay(cheapest)} a day</strong>
              </p>
            )}
          </div>
          <p className="mt-5 text-xs text-[#d9c7ff]">Pay once. It never renews on its own.</p>
        </div>
        <LessonPreview voice={voice} pictures={pictures} />
      </div>
    </Night>
  )
}

export function MemberHero({ until }: { until: string }) {
  const left = daysLeft(until)
  const ending = left <= 14
  return (
    <Night>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <Eyebrow>You’re on Premium</Eyebrow>
          <h1 className="mt-4">{ending ? 'Don’t lose your rhythm.' : 'Everything’s unlocked. Make it count.'}</h1>
          <p className="mt-3 text-sm text-[#e8dcff]">
            Your Premium runs until <strong className="text-[#ffffff]">{date(until)}</strong>.
            {ending && ' Extend now and the new days are added after that, so none are wasted.'}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/today"
              className={`inline-flex min-h-12 items-center gap-2 rounded-2xl px-6 text-sm font-semibold ${ending ? 'order-2 border border-[#ffffff66] text-[#ffffff] hover:bg-[#ffffff1f]' : 'bg-[#ffffff] text-[#4a2399] hover:bg-[#f0e7ff]'}`}
            >
              Study now <Icon name="arrow" className="h-4 w-4" />
            </Link>
            {ending && (
              <a
                href="#passes"
                className="inline-flex min-h-12 items-center rounded-2xl bg-[#ffffff] px-6 text-sm font-semibold text-[#4a2399] hover:bg-[#f0e7ff]"
              >
                Add more days
              </a>
            )}
          </div>
        </div>
        <p className="rounded-2xl border border-[#ffffff2e] bg-[#ffffff14] px-6 py-4 text-center">
          <span className="product-display block">{left}</span>
          <span className="text-xs text-[#d9c7ff]">{left === 1 ? 'day left' : 'days left'}</span>
        </p>
      </div>
    </Night>
  )
}
