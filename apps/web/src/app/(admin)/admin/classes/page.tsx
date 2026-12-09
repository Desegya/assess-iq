'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  ErrorNote, Loading, PageHeader, Pager, SearchBox, Table, day, query, useAdminData, type Page,
} from '@/components/admin/AdminParts'

interface ClassRow {
  id: string
  title: string
  courseCode: string | null
  joinCode: string | null
  joiningOpen: boolean
  createdAt: string
  teacher: { id: string; name: string; email: string } | null
  _count: { assessments: number; enrollments: number }
}

export default function AdminClassesPage() {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const { data, error } = useAdminData<Page<ClassRow>>(`/admin/kwikeval/classes${query({ search, page })}`)

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Classes" intro="Every KwikEval class. Opening one is recorded in the audit log.">
        <SearchBox placeholder="Class, code or lecturer" onSearch={v => { setSearch(v); setPage(1) }} />
      </PageHeader>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!data && !error && <Loading />}
      {data && (
        <>
          <Table head={['Class', 'Lecturer', 'Students', 'Tests', 'Joining', 'Created']} empty={data.items.length === 0}>
            {data.items.map(c => (
              <tr key={c.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-3">
                  <Link href={`/admin/classes/${c.id}`} className="font-medium text-slate-900 hover:text-violet-700">{c.title}</Link>
                  <span className="block text-xs text-slate-500">{[c.courseCode, c.joinCode].filter(Boolean).join(' · ')}</span>
                </td>
                <td className="px-4 py-3">
                  {c.teacher ? (
                    <Link href={`/admin/users/${c.teacher.id}`} className="text-slate-700 hover:text-violet-700">{c.teacher.name}</Link>
                  ) : '—'}
                </td>
                <td className="px-4 py-3 tabular-nums text-slate-600">{c._count.enrollments}</td>
                <td className="px-4 py-3 tabular-nums text-slate-600">{c._count.assessments}</td>
                <td className="px-4 py-3 text-slate-600">{c.joiningOpen ? 'Open' : 'Closed'}</td>
                <td className="px-4 py-3 text-slate-600">{day(c.createdAt)}</td>
              </tr>
            ))}
          </Table>
          <Pager page={data.page} total={data.total} limit={data.limit} onPage={setPage} />
        </>
      )}
    </div>
  )
}
