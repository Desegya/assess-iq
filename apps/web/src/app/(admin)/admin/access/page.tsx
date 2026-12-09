'use client'

import Link from 'next/link'
import { ErrorNote, Loading, PageHeader, Pill, Table, day, useAdmin, useAdminData } from '@/components/admin/AdminParts'

interface Grant {
  role: 'ADMIN' | 'OWNER'
  createdAt: string
  user: { id: string; name: string; email: string; status: string }
}

export default function AdminAccessPage() {
  const me = useAdmin()
  const { data, error } = useAdminData<Grant[]>('/admin/kwikeval/access')

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Admin access"
        intro={
          me.role === 'OWNER'
            ? 'To give someone access, find them under People and open their page.'
            : 'Only owners can give or remove admin access.'
        }
      />
      <div className="mb-4 grid gap-3 text-sm sm:grid-cols-2">
        <div className="card p-4"><Pill value="ADMIN" /><p className="mt-2 text-slate-600">Can use this console: look up people and classes, suspend and reactivate accounts.</p></div>
        <div className="card p-4"><Pill value="OWNER" /><p className="mt-2 text-slate-600">Everything an admin can do, plus giving and removing admin access.</p></div>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!data && !error && <Loading />}
      {data && (
        <Table head={['Person', 'Access', 'Since']} empty={data.length === 0}>
          {data.map(g => (
            <tr key={g.user.id}>
              <td className="px-4 py-3">
                <Link href={`/admin/users/${g.user.id}`} className="font-medium text-slate-900 hover:text-violet-700">{g.user.name}</Link>
                {g.user.id === me.user.id && <span className="ml-2 text-xs text-slate-500">(you)</span>}
                <span className="block text-xs text-slate-500">{g.user.email}</span>
              </td>
              <td className="px-4 py-3"><Pill value={g.role} /></td>
              <td className="px-4 py-3 text-slate-600">{day(g.createdAt)}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  )
}
