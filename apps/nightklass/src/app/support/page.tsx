import type { Metadata } from 'next'
import Link from 'next/link'
import { COMPANY_NAME, SUPPORT_EMAIL } from '@/lib/company'

export const metadata: Metadata = {
  title: 'Help and support',
  description: 'Get help with NightKlass on the web, iPhone, iPad and Android.',
}

const link = 'text-violet-700 underline'
const HELP: { question: string; answer: React.ReactNode }[] = [
  {
    question: 'I can’t sign in',
    answer: (
      <>
        <Link className={link} href="/forgot-password">
          Set a new password
        </Link>{' '}
        with the email on your account. If you joined with Google or Apple, use the same button to
        sign in. Your account is the same on the website and in the app.
      </>
    ),
  },
  {
    question: 'My lesson or quiz won’t load',
    answer:
      'Check your internet, then try again. New lessons can take a minute or two to write. If you have reached a daily limit, you will have more the next day.',
  },
  {
    question: 'How do I study without internet?',
    answer:
      'In the app, open a course while you are online and choose “Save for offline study”. Only lessons that have already been written can be saved.',
  },
  {
    question: 'Something in a lesson or answer is wrong',
    answer:
      'AI can make mistakes. Report the lesson from its own page so we can look at it, and check anything important against your course notes.',
  },
  {
    question: 'How do I turn AI off?',
    answer:
      'In the app, open your account page and switch off “Use AI”. You can still read lessons you already have, review flashcards and follow your plan.',
  },
  {
    question: 'How do I delete my account?',
    answer: (
      <>
        You can do it yourself at any time. See{' '}
        <Link className={link} href="/delete-account">
          how to delete your account
        </Link>
        .
      </>
    ),
  },
]

/** Public, because the App Store and Google Play link to it. */
export default function SupportPage() {
  const email = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('NightKlass help')}`
  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-10">
      <header className="space-y-2">
        <Link href="/" className="text-sm text-violet-700">
          ← NightKlass
        </Link>
        <h1 className="font-heading text-3xl font-bold text-slate-900">Help and support</h1>
        <p className="text-sm text-slate-700">
          For the NightKlass website and the app on iPhone, iPad and Android.
        </p>
      </header>

      <section className="space-y-2">
        <h2 className="font-heading text-lg font-semibold text-slate-900">Contact us</h2>
        <p className="text-sm leading-6 text-slate-700">
          Email{' '}
          <a className={link} href={email}>
            {SUPPORT_EMAIL}
          </a>
          . Tell us what you were doing, what happened, and which phone or browser you use. A
          screenshot helps. Never send us your password.
        </p>
      </section>

      <section className="space-y-5">
        <h2 className="font-heading text-lg font-semibold text-slate-900">Common questions</h2>
        {HELP.map(({ question, answer }) => (
          <div key={question} className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900">{question}</h3>
            <p className="text-sm leading-6 text-slate-700">{answer}</p>
          </div>
        ))}
      </section>

      <p className="text-sm text-slate-700">
        NightKlass is run by {COMPANY_NAME}. Read our{' '}
        <Link className={link} href="/privacy">
          privacy notice
        </Link>{' '}
        and{' '}
        <Link className={link} href="/terms">
          terms of use
        </Link>
        .
      </p>
    </main>
  )
}
