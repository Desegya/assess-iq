import type { Metadata } from 'next'
import Link from 'next/link'
import { PRIVACY_NOTICE_VERSION, SUPPORT_EMAIL } from '@/lib/privacy'
import { COMPANY_NAME } from '@/lib/company'

export const metadata: Metadata = { title: 'Privacy notice' }

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="font-heading text-lg font-semibold text-slate-900">{title}</h2>
      <div className="space-y-2 text-sm leading-6 text-slate-700">{children}</div>
    </section>
  )
}

export default function PrivacyPage() {
  const contact = (
    <a className="text-violet-700 underline" href={`mailto:${SUPPORT_EMAIL}`}>
      {SUPPORT_EMAIL}
    </a>
  )
  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-10">
      <header className="space-y-2">
        <Link href="/" className="text-sm text-violet-700">
          ← Nightklass
        </Link>
        <h1 className="font-heading text-3xl font-bold text-slate-900">Privacy notice</h1>
        <p className="text-sm text-slate-500">Version {PRIVACY_NOTICE_VERSION}</p>
        <p className="text-sm text-slate-700">
          This notice explains what Nightklass stores about you, why, who helps us process it, and
          how you can get a copy or delete it. If you are under 18, please read it with a parent or
          guardian.
        </p>
      </header>

      <Section title="Payment records after account deletion">
        <p>
          Deleting your account removes your learning data and anonymizes your account profile.
          Payment, pass, withdrawal (including the bank account paid) and administrator audit records remain linked to the anonymized account
          record for accounting and payment support. Your account export includes your payment and
          pass history.
        </p>
      </Section>

      <Section title="Who we are">
        <p>
          Nightklass is run by {COMPANY_NAME}, which is responsible for the information described in
          this notice. To contact us, use {contact}.
        </p>
      </Section>

      <Section title="What we collect">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Account details: your name, email address and a scrambled (hashed) version of your
            password.
          </li>
          <li>
            If you sign in with Google or Apple: your name, email address (or Apple’s private
            forwarding address) and an ID that tells us it is you. We never see your Google or Apple
            password.
          </li>
          <li>
            Study profile you choose to give: study stage (for example SS3, school leaver or
            university level), country, institution type and, for university students, programme,
            level and GPA entries.
          </li>
          <li>
            Payment records: pass type, payment reference, amount, discount, outcome and access
            dates. Paystack handles paid checkout; Nightklass does not collect your card details.
          </li>
          <li>
            If you use Refer and earn: who joined through your invite, what you earned, and the bank
            account you add for withdrawals. A friend who invited you sees your first name, when you
            joined and what they earned from your purchase, which can show that you bought a pass.
          </li>
          <li>Exam goals: WAEC or JAMB, exam year, series and the subjects you choose.</li>
          <li>
            Your learning activity: courses, topics, notes and files you upload, quiz and mock
            answers, written answers, results, flashcards, study plans and the questions you report.
          </li>
          <li>
            Questions you ask the AI study tutor and its answers, so you can read them again. You can
            delete any of them.
          </li>
          <li>
            Technical records: sign-in times, active sessions and records of AI requests (which
            feature, the model used, size and cost).
          </li>
        </ul>
        <p>
          We do not ask for your date of birth, phone number, home address, school ID or identity
          documents.
        </p>
      </Section>

      <Section title="Why we use it">
        <p>
          To run your account, build study plans, generate lessons and practice, mark answers, show
          your progress, keep the service secure (for example limiting repeated sign-in attempts)
          and fix problems. We do not sell your information or use it for advertising.
        </p>
      </Section>

      <Section title="AI features">
        <p>
          When you use lessons, chat, practice generation, flashcards, outline extraction or
          written-answer marking, the relevant content — such as your courses and topics, your
          school, programme and level, your notes, uploaded document text, photos of course outlines,
          questions and your written answers — is sent to our AI provider, OpenAI, to produce a
          response. We do not add your name, email address or password. The app asks for your
          permission first, and you can withdraw it on your account page there. Do not include personal details (such as phone numbers or addresses) in notes,
          uploads or answers.
        </p>
        <p>
          AI marking and feedback are practice estimates. They can be wrong and are not official
          WAEC or JAMB results.
        </p>
      </Section>

      <Section title="Who processes your information for us">
        <ul className="list-disc space-y-1 pl-5">
          <li>Railway — hosts our server and database.</li>
          <li>Vercel — hosts the Nightklass website.</li>
          <li>
            Cloudflare R2 — stores files you upload. Files are private and opened only through
            short-lived links.
          </li>
          <li>OpenAI — processes text for AI features, as described above.</li>
          <li>
            Paystack — takes payments, checks the name on a bank account you add and sends your Refer
            and earn withdrawals.
          </li>
          <li>
            Resend — sends our emails: password resets, and the study reminders, summaries, tips and
            news you have not turned off. A reminder can name your course, topic, exam date or quiz
            score. Every one of them has a link to stop it.
          </li>
          <li>
            Google and Apple — confirm who you are, only if you choose to sign in with them.
          </li>
          <li>
            YouTube (Google) — receives topic names (not your details) to suggest study videos.
          </li>
        </ul>
        <p>
          These providers may process information outside Nigeria, including in the United States,
          under their own terms.
        </p>
      </Section>

      <Section title="How long we keep it">
        <p>
          We keep your account and learning records until you delete your account. Password-reset
          links expire after 30 minutes, email confirmation links after 48 hours and sign-in
          sessions after 7 days of inactivity.
        </p>
        <p>
          When you delete your account we remove your profile details, learning content, uploaded
          files, exam records and sessions straight away. We keep only an anonymous placeholder
          linked to AI cost records (no content) so our accounts stay accurate. Copies may remain in
          database backups until those backups expire.
        </p>
      </Section>

      <Section title="Your choices and rights">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>See and download your data:</strong> Account → Download my data.
          </li>
          <li>
            <strong>Correct it:</strong> edit your profile and study details in the app, or contact
            us.
          </li>
          <li>
            <strong>Delete it:</strong> Account → Delete my account. This cannot be undone. See{' '}
            <Link className="text-violet-700 underline" href="/delete-account">
              how to delete your account
            </Link>
            , including if you cannot sign in.
          </li>
          <li>
            <strong>Ask a question or complain:</strong> contact {contact}. You can also contact the
            Nigeria Data Protection Commission.
          </li>
        </ul>
        <p>
          Accounts created through a school or institution are managed by that institution; ask your
          institution administrator about your data.
        </p>
      </Section>

      <Section title="Changes">
        <p>
          If we change this notice we will update the version above and ask you to review it when it
          matters for how we use your information.
        </p>
      </Section>
    </main>
  )
}
