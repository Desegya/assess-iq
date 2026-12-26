import type { Metadata } from 'next'
import Link from 'next/link'
import { COMPANY_NAME, SUPPORT_EMAIL } from '@/lib/company'

export const metadata: Metadata = {
  title: 'Delete your account',
  description: 'How to delete your NightKlass account and what happens to your data.',
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="font-heading text-lg font-semibold text-slate-900">{title}</h2>
      <div className="space-y-2 text-sm leading-6 text-slate-700">{children}</div>
    </section>
  )
}

/** Public, because Google Play links to it for people who no longer have the app or a login. */
export default function DeleteAccountPage() {
  const email = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Delete my NightKlass account')}`
  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-10">
      <header className="space-y-2">
        <Link href="/" className="text-sm text-violet-700">
          ← NightKlass
        </Link>
        <h1 className="font-heading text-3xl font-bold text-slate-900">Delete your account</h1>
        <p className="text-sm text-slate-700">
          You can delete your NightKlass account and its data yourself, at any time. NightKlass is run
          by {COMPANY_NAME}.
        </p>
      </header>

      <Section title="On this website">
        <ol className="list-decimal space-y-1 pl-5">
          <li>Open your account page and sign in if asked.</li>
          <li>Download your data first if you want a copy.</li>
          <li>
            Go to <strong>Delete my account</strong> and follow the steps to confirm it is you.
          </li>
        </ol>
        <p className="pt-2">
          <Link href="/account" className="inline-flex rounded-xl bg-violet-700 px-5 py-3 font-semibold text-white hover:bg-violet-800">
            Go to my account
          </Link>
        </p>
      </Section>

      <Section title="In the app">
        <p>
          Open your account page, choose <strong>Delete my account</strong> at the bottom, and confirm
          it is you.
        </p>
      </Section>

      <Section title="If you can’t sign in">
        <p>
          If you forgot your password, you can{' '}
          <Link className="text-violet-700 underline" href="/forgot-password">
            set a new one
          </Link>
          . Otherwise, email{' '}
          <a className="text-violet-700 underline" href={email}>
            {SUPPORT_EMAIL}
          </a>{' '}
          from the address on your account and ask us to delete it. We may ask a question to check that
          the account is yours.
        </p>
      </Section>

      <Section title="What is deleted">
        <p>
          Your profile details, courses, lessons, notes, uploaded files, quizzes, mocks, flashcards,
          study plans, grades and progress are removed straight away, and you are signed out
          everywhere. This cannot be undone. Any time left on a Premium pass is lost.
        </p>
      </Section>

      <Section title="What is kept">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Payment, pass and administrator records, linked to an anonymous record instead of your
            name and email. We need them for accounting and payment support.
          </li>
          <li>Records of what AI requests cost, without what you wrote.</li>
          <li>Copies in database backups, until those backups expire.</li>
        </ul>
      </Section>

      <Section title="Delete only some of your data">
        <p>
          You don’t have to close your account. While signed in you can delete a course, an uploaded
          file or a question you asked the study tutor.
        </p>
      </Section>

      <Section title="School accounts">
        <p>
          If your school or institution created your account, ask its administrator to delete it.
        </p>
      </Section>

      <p className="text-sm text-slate-700">
        Read more in our{' '}
        <Link className="text-violet-700 underline" href="/privacy">
          privacy notice
        </Link>
        .
      </p>
    </main>
  )
}
