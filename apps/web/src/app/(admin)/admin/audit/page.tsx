'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ErrorNote, Loading, PageHeader, Pager, SearchBox, Table, moment, query, useAdminData, type Page } from '@/components/admin/AdminParts'

interface Entry {
  id: string
  action: string
  resourceType: string
  resourceId: string
  resourceName: string | null
  metadata: { reason?: string; from?: string; to?: string } | null
  createdAt: string
  actor: { id: string; name: string }
}

const ACTION: Record<string, string> = {
  OWNER_BOOTSTRAPPED: 'Became the first owner',
  USER_SUSPENDED: 'Suspended',
  USER_REACTIVATED: 'Reactivated',
  ADMIN_ACCESS_CHANGED: 'Changed admin access for',
  CLASS_VIEWED: 'Opened class',
}
const ROLE: Record<string, string> = { NONE: 'none', ADMIN: 'admin', OWNER: 'owner' }

export default function AdminAuditPage() {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const { data, error } = useAdminData<Page<Entry>>(`/admin/kwikeval/audit${query({ search, page, limit: 50 })}`)

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Audit log" intro="Everything done in this console, newest first. Entries can't be edited or deleted.">
        <SearchBox placeholder="Search admin, action or id" onSearch={v => { setSearch(v); setPage(1) }} />
      </PageHeader>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!data && !error && <Loading />}
      {data && (
        <>
          <Table head={['When', 'Admin', 'What', 'Reason']} empty={data.items.length === 0}>
            {data.items.map(e => {
              const target = e.resourceName ?? e.resourceId
              const href = e.resourceType === 'user' ? `/admin/users/${e.resourceId}` : e.resourceType === 'class' ? `/admin/classes/${e.resourceId}` : null
              return (
                <tr key={e.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">{moment(e.createdAt)}</td>
                  <td className="px-4 py-3">
                    <Link href={`/admin/users/${e.actor.id}`} className="font-medium text-slate-900 hover:text-violet-700">{e.actor.name}</Link>
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {ACTION[e.action] ?? e.action}{' '}
                    {e.action !== 'OWNER_BOOTSTRAPPED' && (href ? <Link href={href} className="font-medium hover:text-violet-700">{target}</Link> : target)}
                    {e.action === 'ADMIN_ACCESS_CHANGED' && e.metadata?.from && (
                      <span className="text-slate-500">: {ROLE[e.metadata.from] ?? e.metadata.from} → {ROLE[e.metadata.to ?? ''] ?? e.metadata.to}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{e.metadata?.reason ?? '—'}</td>
                </tr>
              )
            })}
          </Table>
          <Pager page={data.page} total={data.total} limit={data.limit} onPage={setPage} />
        </>
      )}
    </div>
  )
}
