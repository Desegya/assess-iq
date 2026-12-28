import type { Metadata } from 'next'
import AuthLayout from '../(auth)/layout'
import { EmailLinkChoices } from '@/components/account/EmailLinkChoices'

export const metadata: Metadata = { title: 'Your emails', robots: { index: false }, referrer: 'no-referrer' }

export default function Page() {
  return (
    <AuthLayout>
      <EmailLinkChoices />
    </AuthLayout>
  )
}
