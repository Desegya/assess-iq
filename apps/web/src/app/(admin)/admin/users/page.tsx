'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import {
  ErrorNote, Loading, PageHeader, Pager, Pill, SearchBox, Table, day, query, useAdminData, type Page,
} from '@/components/admin/AdminParts'

interface Person {
  id: string
  name: string
  email: string
  kind: 'lecturer' | 'student'
  status: string
  institution: string | null
  createdAt: string
  lastLoginAt: string | null
  kwikevalAdmin: { role: 'ADMIN' | 'OWNER' } | null
  _count: { enrollments: number; teacherCourses: number }
}

const KINDS = [
  { value: '', label: 'Everyone' },
  { value: 'lecturer', label: 'Lecturers' },
  { value: 'student', label: 'Students' },
]

function People() {
  const params = useSearchParams()
  const [kind, setKind] = useState(params.get('kind') ?? '')
  const [status, setStatus] = useState(params.get('status') ?? '')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const { data, error } = useAdminData<Page<Person>>(`/admin/kwikeval/users${query({ kind, status, search, page })}`)

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="People" intro="Lecturers, and students who have joined at least one class.">
        <SearchBox placeholder="Search name or email" onSearch={v => { setSearch(v); setPage(1) }} />
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {KINDS.map(k => (
          <button
            key={k.value}
            type="button"
            aria-pressed={kind === k.value}
            onClick={() => { setKind(k.value); setPage(1) }}
            className={`rounded-xl border px-3 py-1.5 text-sm ${kind === k.value ? 'border-violet-300 bg-violet-50 text-violet-800' : 'border-slate-200 text-slate-600'}`}
          >
            {k.label}
          </button>
        ))}
        <select
          aria-label="Account status"
          value={status}
          onChange={e => { setStatus(e.target.value); setPage(1) }}
          className="input-base !w-auto sm:ml-auto"
        >
          <option value="">Any status</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
          <option value="PENDING">Pending</option>
          <option value="INACTIVE">Inactive</option>
        </select>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}
      {!data && !error && <Loading />}
      {data && (
        <>
          <Table head={['Name', 'Type', 'Status', 'Classes', 'Joined', 'Last sign-in']} empty={data.items.length === 0}>
            {data.items.map(p => (
              <tr key={p.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-3">
                  <Link href={`/admin/users/${p.id}`} className="font-medium text-slate-900 hover:text-violet-700">{p.name}</Link>
                  <span className="block text-xs text-slate-500">{p.email}</span>
                </td>
                <td className="px-4 py-3 text-slate-600">
                  {p.kind === 'lecturer' ? 'Lecturer' : 'Student'}
                  {p.kwikevalAdmin && <span className="ml-2"><Pill value={p.kwikevalAdmin.role} /></span>}
                </td>
                <td className="px-4 py-3"><Pill value={p.status} /></td>
                <td className="px-4 py-3 tabular-nums text-slate-600">{p.kind === 'lecturer' ? p._count.teacherCourses : p._count.enrollments}</td>
                <td className="px-4 py-3 text-slate-600">{day(p.createdAt)}</td>
                <td className="px-4 py-3 text-slate-600">{day(p.lastLoginAt)}</td>
              </tr>
            ))}
          </Table>
          <Pager page={data.page} total={data.total} limit={data.limit} onPage={setPage} />
        </>
      )}
    </div>
  )
}

export default function AdminPeoplePage() {
  return (
    <Suspense fallback={<Loading />}>
      <People />
    </Suspense>
  )
}
