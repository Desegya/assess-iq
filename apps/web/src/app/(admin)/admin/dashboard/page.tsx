'use client'

import Link from 'next/link'
import { ErrorNote, Loading, PageHeader, usd, useAdminData } from '@/components/admin/AdminParts'

interface Overview {
  lecturers: number
  students: number
  newLecturers30d: number
  newStudents30d: number
  suspended: number
  classes: number
  publishedTests: number
  testsSubmitted: number
  testsSubmitted30d: number
  aiCostUsd: number
  aiCostUsd30d: number
  topSpenders30d: { userId: string; costUsd: number; calls: number; user: { name: string; email: string } | null }[]
}

export default function AdminOverviewPage() {
  const { data, error } = useAdminData<Overview>('/admin/kwikeval/overview')

  const tiles = data
    ? [
        { label: 'Lecturers', value: data.lecturers, note: `${data.newLecturers30d} new in 30 days`, href: '/admin/users?kind=lecturer' },
        { label: 'Students in classes', value: data.students, note: `${data.newStudents30d} new in 30 days`, href: '/admin/users?kind=student' },
        { label: 'Classes', value: data.classes, href: '/admin/classes' },
        { label: 'Tests published', value: data.publishedTests },
        { label: 'Tests submitted', value: data.testsSubmitted, note: `${data.testsSubmitted30d} in 30 days` },
        { label: 'Suspended accounts', value: data.suspended, href: '/admin/users?status=SUSPENDED' },
        { label: 'AI spend, 30 days', value: usd(data.aiCostUsd30d), note: `${usd(data.aiCostUsd)} all time`, href: '/admin/ai' },
      ]
    : []

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Platform overview" intro="KwikEval across every lecturer and class." />
      {error && <ErrorNote>{error}</ErrorNote>}
      {!data && !error && <Loading />}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map(t => {
          const body = (
            <>
              <p className="text-sm text-slate-500">{t.label}</p>
              <p className="mt-1 text-3xl font-semibold text-slate-900">{typeof t.value === 'number' ? t.value.toLocaleString() : t.value}</p>
              {t.note && <p className="mt-1 text-xs text-slate-500">{t.note}</p>}
            </>
          )
          return t.href ? (
            <Link key={t.label} href={t.href} className="card block p-5 transition-shadow hover:shadow-card-hover">{body}</Link>
          ) : (
            <div key={t.label} className="card p-5">{body}</div>
          )
        })}
      </div>

      {data && (
        <section className="card mt-6 p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="product-section-title">Biggest AI spenders, last 30 days</h2>
            <Link href="/admin/ai" className="text-sm font-medium text-violet-700">See all</Link>
          </div>
          {data.topSpenders30d.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No AI use in the last 30 days.</p>
          ) : (
            <ol className="mt-3 divide-y divide-slate-50">
              {data.topSpenders30d.map(s => (
                <li key={s.userId} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                  <Link href={`/admin/users/${s.userId}`} className="min-w-0 truncate font-medium text-slate-900 hover:text-violet-700">
                    {s.user?.name ?? 'Deleted account'}
                    <span className="ml-2 font-normal text-slate-500">{s.user?.email}</span>
                  </Link>
                  <span className="shrink-0 tabular-nums text-slate-700">{usd(s.costUsd)} · {s.calls} calls</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  )
}
