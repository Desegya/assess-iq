'use client'

import Link from 'next/link'
import { AuthGuard } from '@/components/auth/AuthGuard'
import { AppShell, type NavSection } from '@/components/layout/AppShell'
import { ICONS } from '@/components/layout/icons'
import { AdminProvider, useAdminGrant } from '@/components/admin/AdminParts'
import { useAuth } from '@/contexts/auth-context'
import { homeFor } from '@/lib/auth-routes'

const SECTIONS: NavSection[] = [
  {
    label: 'Platform',
    items: [
      { href: '/admin/dashboard', label: 'Overview', icon: ICONS.chart, mobile: true },
      { href: '/admin/users', label: 'People', icon: ICONS.students, mobile: true },
      { href: '/admin/classes', label: 'Classes', icon: ICONS.classes, mobile: true },
      { href: '/admin/ai', label: 'AI spend', icon: ICONS.spend, mobile: true },
    ],
  },
  {
    label: 'Oversight',
    items: [
      { href: '/admin/access', label: 'Admin access', icon: ICONS.shield },
      { href: '/admin/audit', label: 'Audit log', icon: ICONS.log, mobile: true },
    ],
  },
]

function AdminGate({ children }: { children: React.ReactNode }) {
  const me = useAdminGrant()
  const { user } = useAuth()

  if (me === undefined) return <p role="status" className="p-8 text-sm text-slate-500">Checking access…</p>
  if (me === null) {
    return (
      <div className="mx-auto max-w-md py-24 text-center">
        <h1 className="font-heading text-xl font-bold text-slate-900">You don&rsquo;t have admin access</h1>
        <p className="mt-2 text-sm text-slate-500">
          The KwikEval admin console is only for people a KwikEval owner has given access to.
        </p>
        <Link href={homeFor(user?.role)} className="btn-primary mt-6 inline-flex">Go to my home page</Link>
      </div>
    )
  }
  return (
    <AppShell
      home="/admin/dashboard"
      tagline="KwikEval platform"
      roleLabel={me.role === 'OWNER' ? 'Owner' : 'Admin'}
      sections={SECTIONS}
      aside={
        <div className="rounded-2xl border border-[#eee5fa] bg-[#faf7ff] p-4">
          <p className="text-xs leading-relaxed text-[#6d6378]">
            Every change you make here is recorded with your reason, and other admins can read it.
          </p>
        </div>
      }
    >
      <AdminProvider value={me}>{children}</AdminProvider>
    </AppShell>
  )
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <AdminGate>{children}</AdminGate>
    </AuthGuard>
  )
}
