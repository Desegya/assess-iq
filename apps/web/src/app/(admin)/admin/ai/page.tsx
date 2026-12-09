'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ErrorNote, Loading, PageHeader, Pager, Pill, Table, query, usd, useAdminData, type Page } from '@/components/admin/AdminParts'

interface SpendRow {
  userId: string
  costUsd: number
  tokens: number
  calls: number
  user: { id: string; name: string; email: string; status: string; institution: string | null } | null
}
interface Spend extends Page<SpendRow> {
  days: number
  totalCostUsd: number
  totalTokens: number
}

const PERIODS = [7, 30, 90, 365]

export default function AdminAiSpendPage() {
  const [days, setDays] = useState(30)
  const [page, setPage] = useState(1)
  const { data, error } = useAdminData<Spend>(`/admin/kwikeval/ai-spend${query({ days, page })}`)

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="AI spend" intro="What each lecturer's AI use (question generation, reading notes) has cost, most first.">
        <div className="flex gap-2" role="group" aria-label="Period">
          {PERIODS.map(d => (
            <button
              key={d}
              type="button"
              aria-pressed={days === d}
              onClick={() => { setDays(d); setPage(1) }}
              className={`rounded-xl border px-3 py-1.5 text-sm ${days === d ? 'border-violet-300 bg-violet-50 text-violet-800' : 'border-slate-200 text-slate-600'}`}
            >
              {d === 365 ? '1 year' : `${d} days`}
            </button>
          ))}
        </div>
      </PageHeader>

      {error && <ErrorNote>{error}</ErrorNote>}
      {!data && !error && <Loading />}
      {data && (
        <>
          <div className="mb-4 grid gap-4 sm:grid-cols-3">
            <div className="card p-5"><p className="text-sm text-slate-500">Total spend</p><p className="mt-1 text-3xl font-semibold">{usd(data.totalCostUsd)}</p></div>
            <div className="card p-5"><p className="text-sm text-slate-500">Lecturers using AI</p><p className="mt-1 text-3xl font-semibold">{data.total.toLocaleString()}</p></div>
            <div className="card p-5"><p className="text-sm text-slate-500">Tokens</p><p className="mt-1 text-3xl font-semibold">{data.totalTokens.toLocaleString()}</p></div>
          </div>
          <Table head={['Lecturer', 'Spend', 'Share', 'Requests', 'Tokens']} empty={data.items.length === 0}>
            {data.items.map(r => (
              <tr key={r.userId}>
                <td className="px-4 py-3">
                  <Link href={`/admin/users/${r.userId}`} className="font-medium text-slate-900 hover:text-violet-700">{r.user?.name ?? 'Deleted account'}</Link>
                  {r.user && r.user.status !== 'ACTIVE' && <span className="ml-2"><Pill value={r.user.status} /></span>}
                  <span className="block text-xs text-slate-500">{r.user?.email}</span>
                </td>
                <td className="px-4 py-3 font-semibold tabular-nums">{usd(r.costUsd)}</td>
                <td className="px-4 py-3 tabular-nums text-slate-600">
                  {data.totalCostUsd > 0 ? `${Math.round((r.costUsd / data.totalCostUsd) * 100)}%` : '—'}
                </td>
                <td className="px-4 py-3 tabular-nums text-slate-600">{r.calls.toLocaleString()}</td>
                <td className="px-4 py-3 tabular-nums text-slate-600">{r.tokens.toLocaleString()}</td>
              </tr>
            ))}
          </Table>
          <Pager page={data.page} total={data.total} limit={data.limit} onPage={setPage} />
        </>
      )}
    </div>
  )
}
