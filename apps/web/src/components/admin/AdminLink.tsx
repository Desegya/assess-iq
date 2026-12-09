'use client'

import Link from 'next/link'
import { useAdminGrant } from './AdminParts'

/** Sidebar link into the admin console, shown only to people with a KwikEval admin grant. */
export function AdminLink() {
  const me = useAdminGrant()
  if (!me) return null
  return (
    <Link
      href="/admin/dashboard"
      className="mb-3 flex items-center justify-between rounded-2xl border border-violet-200 bg-white px-4 py-3 text-sm font-medium text-violet-800 hover:bg-violet-50"
    >
      Admin console
      <span className="text-xs font-semibold uppercase tracking-wide text-violet-500">{me.role === 'OWNER' ? 'Owner' : 'Admin'}</span>
    </Link>
  )
}
