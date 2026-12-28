import type { Metadata } from 'next'
import Link from 'next/link'
import { COMPANY_NAME, SUPPORT_EMAIL } from '@/lib/company'

export const metadata: Metadata = { title: 'Terms of use' }

const UPDATED = '28 December 2026'

function Section({
  id,
  title,
  children,
}: {
  id?: string
  title: string
  children: React.ReactNode
}) {
  return (
    <section id={id} className="scroll-mt-6 space-y-2">
      <h2 className="font-heading text-lg font-semibold text-slate-900">{title}</h2>
      <div className="space-y-2 text-sm leading-6 text-slate-700">{children}</div>
    </section>
  )
}

export default function TermsPage() {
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
        <h1 className="font-heading text-3xl font-bold text-slate-900">Terms of use</h1>
        <p className="text-sm text-slate-500">Last updated {UPDATED}</p>
        <p className="text-sm text-slate-700">
          These terms are an agreement between you and {COMPANY_NAME}, which runs Nightklass. By
          creating an account or buying a Premium pass you agree to them and to our{' '}
          <Link href="/privacy" className="text-violet-700 underline">
            privacy notice
          </Link>
          .
        </p>
      </header>

      <Section title="Your account">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Use your real name and an email address you control, and keep your password private.
          </li>
          <li>
            You are responsible for what happens under your account. One account is for one person.
          </li>
          <li>
            If you are under 18, you need a parent or guardian&rsquo;s permission to use Nightklass.
          </li>
        </ul>
      </Section>

      <Section title="Your notes and uploads">
        <p>
          You keep ownership of the notes, files and answers you add. You let us store and process
          them only to run Nightklass for you, for example to build lessons, practice questions and
          study plans. Only upload material you have the right to use, and do not upload other
          people&rsquo;s personal information.
        </p>
      </Section>

      <Section title="AI help">
        <p>
          Lessons, explanations, questions and marking are produced with AI. They can be wrong or
          incomplete, so check important points against your course material. Marks and predictions
          in Nightklass are practice estimates, not official results from your school, WAEC or JAMB.
        </p>
      </Section>

      <Section title="Fair use">
        <p>
          Do not try to access other people&rsquo;s accounts or data, get around usage limits,
          overload the service, resell access, or use Nightklass for anything unlawful. We may limit
          or suspend accounts that do.
        </p>
      </Section>

      <Section id="premium" title="Premium passes">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Nightklass has a free plan. Premium includes the features and allowances shown in your
            purchase review. The final price, any discount, pass duration and included limits are
            shown before you confirm. Existing purchased benefits are preserved for the purchased
            term.
          </li>
          <li>
            A pass is a one-off payment in naira through Paystack. It is not a subscription and
            never renews on its own.
          </li>
          <li>
            A pass starts as soon as payment is confirmed. If you already have Premium, the new pass
            starts when your current one ends, so no days are lost.
          </li>
          <li>
            Complimentary access and promotional discounts apply for the stated duration and
            eligibility. A 100% discount activates access without a Paystack charge. Complimentary
            access never creates an automatic payment.
          </li>
          <li>A pass belongs to your account and cannot be transferred or exchanged for cash.</li>
          <li>
            Premium features have fair-use limits (for example minutes of Nigerian-voice audio each
            month). When a limit is reached, the free version of that feature keeps working.
          </li>
        </ul>
      </Section>

      <Section id="refunds" title="Refunds">
        <p>
          Because a pass gives you access straight away, payments are generally not refundable. We
          will refund you if:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>you were charged more than once for the same purchase;</li>
          <li>you paid but your pass was never added and we cannot fix it;</li>
          <li>
            Premium was unavailable for a long period because of a fault on our side. In that case
            we refund, or add back, the days you could not use;
          </li>
          <li>
            we stop offering Premium or close Nightklass while your pass still has days left. We
            refund the unused days.
          </li>
        </ul>
        <p>
          To ask for a refund, email {contact} within 14 days of the problem, with the email on your
          account and your Paystack payment reference. Approved refunds go back to the original
          payment method through Paystack; how long they take to reach you depends on Paystack and
          your bank.
        </p>
        <p>
          Unused days are not refunded if you delete your account or if we suspend it for breaking
          these terms. This does not affect any rights you have under Nigerian consumer protection
          law.
        </p>
      </Section>

      <Section id="refer" title="Refer and earn">
        <p>This applies when Refer and earn is open. Your page in the app shows the current rates.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            You earn when someone new signs up through your invite and buys a pass. The rate is the
            one in force on the day they pay. Later changes do not affect money already earned.
          </li>
          <li>
            Earnings wait for the number of days shown before you can withdraw them. If the sale is
            refunded or reversed, the earning is taken back, including from later earnings if it was
            already paid to you.
          </li>
          <li>
            Withdrawals go to a Nigerian bank account and are checked by us first. We may refuse
            earnings from accounts you control yourself, misleading adverts, spam or fraud.
          </li>
          <li>Any tax on what you earn is yours to handle.</li>
          <li>
            If you are under 18, a parent or guardian must agree to you taking part and to the bank
            account used.
          </li>
          <li>
            We may change or close the programme. Money you had already earned can still be withdrawn
            once it reaches the minimum. Unpaid earnings end if you delete your account.
          </li>
        </ul>
      </Section>

      <Section title="Availability and changes to the service">
        <p>
          We work to keep Nightklass available and your work safe, but we cannot promise it will
          never be interrupted or free of errors. We may change, add or remove features. If a change
          takes away a Premium feature you paid for, the refund terms above apply.
        </p>
      </Section>

      <Section title="Our responsibility">
        <p>
          Nightklass is a study aid. We are not responsible for exam or course results, or for
          losses caused by relying on AI content. As far as the law allows, our total responsibility
          to you is limited to what you paid us in the 12 months before the problem.
        </p>
      </Section>

      <Section title="Ending your account">
        <p>
          You can delete your account at any time from Account → Delete my account. We may close
          accounts that break these terms, and will tell you why unless the law or security stops
          us.
        </p>
      </Section>

      <Section title="Changes and contact">
        <p>
          We may update these terms; the date above shows the latest version, and we will tell you
          in the app about important changes. These terms are governed by the laws of Nigeria.
          Questions: {contact}.
        </p>
      </Section>
    </main>
  )
}
