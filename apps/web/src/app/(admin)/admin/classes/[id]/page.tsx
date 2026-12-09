'use client'

import { use } from 'react'
import Link from 'next/link'
import { ErrorNote, Loading, Pill, Table, day, moment, useAdminData } from '@/components/admin/AdminParts'

interface ClassDetail {
  id: string
  title: string
  courseCode: string | null
  subject: string
  joinCode: string | null
  joinPolicy: 'EMAIL_DOMAIN' | 'EMAIL_LIST' | 'APPROVAL' | 'OPEN_LINK'
  joiningOpen: boolean
  allowedEmailDomains: string[]
  allowedEmailCount: number
  createdAt: string
  teacher: { id: string; name: string; email: string; status: string } | null
  roster: { id: string; status: string; createdAt: string; student: { id: string; name: string; email: string; status: string } }[]
  tests: {
    id: string
    title: string
    status: string
    durationMinutes: number
    startTime: string | null
    endTime: string | null
    lockedAt: string | null
    requiresCode: boolean
    totalQuestions: number
    createdAt: string
    attempts: { inProgress: number; awaitingMarks: number; marked: number }
  }[]
}

const POLICY: Record<ClassDetail['joinPolicy'], string> = {
  EMAIL_DOMAIN: 'School email addresses only',
  EMAIL_LIST: 'Only listed email addresses',
  APPROVAL: 'Lecturer approves each request',
  OPEN_LINK: 'Anyone with the link',
}

export default function AdminClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { data: c, error } = useAdminData<ClassDetail>(`/admin/kwikeval/classes/${id}`)

  if (error) return <ErrorNote>{error}</ErrorNote>
  if (!c) return <Loading />

  const counts = { ACTIVE: 0, PENDING: 0, REMOVED: 0 } as Record<string, number>
  for (const r of c.roster) counts[r.status] = (counts[r.status] ?? 0) + 1

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link href="/admin/classes" className="text-sm font-medium text-slate-500 hover:text-violet-700">← Classes</Link>

      <section className="card p-6">
        <h1 className="font-heading text-2xl font-bold text-slate-900">{c.title}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {[c.courseCode, c.subject].filter(Boolean).join(' · ')} · created {day(c.createdAt)}
        </p>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-slate-500">Lecturer</dt>
            <dd>
              {c.teacher ? (
                <Link href={`/admin/users/${c.teacher.id}`} className="font-medium hover:text-violet-700">{c.teacher.name}</Link>
              ) : '—'}
              {c.teacher && c.teacher.status !== 'ACTIVE' && <span className="ml-2"><Pill value={c.teacher.status} /></span>}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Class code</dt>
            <dd className="font-mono">{c.joinCode ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Who can join</dt>
            <dd>
              {POLICY[c.joinPolicy]}{!c.joiningOpen && <span className="ml-1 font-medium text-red-700">(joining closed)</span>}
              {c.joinPolicy === 'EMAIL_DOMAIN' && c.allowedEmailDomains.length > 0 && (
                <span className="block text-xs text-slate-500">{c.allowedEmailDomains.join(', ')}</span>
              )}
              {c.joinPolicy === 'EMAIL_LIST' && <span className="block text-xs text-slate-500">{c.allowedEmailCount} addresses on the list</span>}
            </dd>
          </div>
        </dl>
        <p className="mt-4 text-xs text-slate-500">
          Read-only. Questions, answers and test codes are never shown here, and opening this page is recorded in the audit log.
        </p>
      </section>

      <section>
        <h2 className="product-section-title mb-3">Tests ({c.tests.length})</h2>
        <Table head={['Test', 'Status', 'Access', 'Questions', 'Attempts']} empty={c.tests.length === 0}>
          {c.tests.map(t => (
            <tr key={t.id}>
              <td className="px-4 py-3">
                <span className="font-medium text-slate-900">{t.title}</span>
                <span className="block text-xs text-slate-500">{t.durationMinutes} min · created {day(t.createdAt)}</span>
              </td>
              <td className="px-4 py-3">
                <Pill
                  value={t.status === 'DRAFT' ? 'INACTIVE' : 'ACTIVE'}
                  label={t.status === 'DRAFT' ? (t.attempts.marked + t.attempts.awaitingMarks ? 'Unpublished' : 'Draft') : 'Published'}
                />
              </td>
              <td className="px-4 py-3 text-xs text-slate-600">
                {t.lockedAt && <span className="block font-semibold text-red-700">Locked {moment(t.lockedAt)}</span>}
                {t.startTime && <span className="block">Opens {moment(t.startTime)}</span>}
                {t.endTime && <span className="block">Closes {moment(t.endTime)}</span>}
                {t.requiresCode && <span className="block">Code needed</span>}
                {!t.lockedAt && !t.startTime && !t.endTime && !t.requiresCode && 'No limits'}
              </td>
              <td className="px-4 py-3 tabular-nums text-slate-600">{t.totalQuestions}</td>
              <td className="px-4 py-3 text-xs text-slate-600">
                {t.attempts.inProgress > 0 && <span className="block font-medium text-amber-700">{t.attempts.inProgress} writing now</span>}
                <span className="block">{t.attempts.marked} marked</span>
                {t.attempts.awaitingMarks > 0 && <span className="block">{t.attempts.awaitingMarks} awaiting marks</span>}
              </td>
            </tr>
          ))}
        </Table>
      </section>

      <section>
        <h2 className="product-section-title mb-3">
          Students: {counts.ACTIVE} in class{counts.PENDING ? `, ${counts.PENDING} waiting` : ''}{counts.REMOVED ? `, ${counts.REMOVED} removed` : ''}
        </h2>
        <Table head={['Student', 'In this class', 'Account', 'Since']} empty={c.roster.length === 0}>
          {c.roster.map(r => (
            <tr key={r.id}>
              <td className="px-4 py-3">
                <Link href={`/admin/users/${r.student.id}`} className="font-medium text-slate-900 hover:text-violet-700">{r.student.name}</Link>
                <span className="block text-xs text-slate-500">{r.student.email}</span>
              </td>
              <td className="px-4 py-3">
                <Pill value={r.status} label={r.status === 'ACTIVE' ? 'In class' : r.status === 'PENDING' ? 'Waiting' : 'Removed'} />
              </td>
              <td className="px-4 py-3"><Pill value={r.student.status} /></td>
              <td className="px-4 py-3 text-slate-600">{day(r.createdAt)}</td>
            </tr>
          ))}
        </Table>
      </section>
    </div>
  )
}
