'use client'

import { use, useState } from 'react'
import Link from 'next/link'
import { useApi } from '@/hooks/use-api'
import {
  ErrorNote, Loading, Pill, ReasonDialog, day, moment, usd, useAdmin, useAdminData,
} from '@/components/admin/AdminParts'

interface Base {
  id: string
  name: string
  email: string
  kind: 'lecturer' | 'student'
  status: string
  institution: string | null
  createdAt: string
  lastLoginAt: string | null
  emailVerifiedAt: string | null
  organization: { name: string } | null
  kwikevalAdmin: { role: 'ADMIN' | 'OWNER' } | null
  nightklassAdmin: { role: string } | null
  alsoNightklass: boolean
}
interface Lecturer extends Base {
  kind: 'lecturer'
  classes: { id: string; title: string; courseCode: string | null; joiningOpen: boolean; createdAt: string; _count: { assessments: number; enrollments: number } }[]
  tests: { id: string; title: string; status: string; createdAt: string; lockedAt: string | null; course: { id: string; title: string }; _count: { attempts: number } }[]
  ai: { costUsd30d: number; tokens30d: number; calls30d: number; costUsdAllTime: number }
}
interface Student extends Base {
  kind: 'student'
  enrollments: { id: string; status: string; createdAt: string; course: { id: string; title: string; teacher: { name: string } | null } }[]
  attempts: { id: string; status: string; startedAt: string; submittedAt: string | null; percentageScore: number | null; assessment: { title: string; course: { title: string } } }[]
}
type Person = Lecturer | Student

type Dialog = 'suspend' | 'reactivate' | 'grant-admin' | 'grant-owner' | 'revoke' | null

const ATTEMPT: Record<string, string> = {
  IN_PROGRESS: 'Writing now',
  SUBMITTED: 'Awaiting marks',
  AUTO_SUBMITTED: 'Awaiting marks (timed out)',
  GRADED: 'Marked',
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card p-6">
      <h2 className="product-section-title">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  )
}

export default function AdminPersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const api = useApi()
  const me = useAdmin()
  const { data: p, error, reload } = useAdminData<Person>(`/admin/kwikeval/users/${id}`)
  const [dialog, setDialog] = useState<Dialog>(null)

  if (error) return <ErrorNote>{error}</ErrorNote>
  if (!p) return <Loading />

  const isSelf = p.id === me.user.id
  const isAdmin = !!p.kwikevalAdmin || !!p.nightklassAdmin
  const setStatus = (status: 'ACTIVE' | 'SUSPENDED') => async (reason: string) => {
    await api.patch(`/admin/kwikeval/users/${id}/status`, { status, reason })
    reload()
  }
  const setAccess = (role: 'ADMIN' | 'OWNER' | 'NONE') => async (reason: string) => {
    await api.patch(`/admin/kwikeval/users/${id}/admin-access`, { role, reason })
    reload()
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link href="/admin/users" className="text-sm font-medium text-slate-500 hover:text-violet-700">← People</Link>

      {/* Profile */}
      <section className="card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-heading text-2xl font-bold text-slate-900">{p.name}</h1>
              <Pill value={p.status} />
              {p.kwikevalAdmin && <Pill value={p.kwikevalAdmin.role} label={p.kwikevalAdmin.role === 'OWNER' ? 'KwikEval owner' : 'KwikEval admin'} />}
            </div>
            <p className="mt-1 text-sm text-slate-600">{p.email}</p>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
              <div><dt className="text-xs text-slate-500">Type</dt><dd>{p.kind === 'lecturer' ? 'Lecturer' : 'Student'}</dd></div>
              <div><dt className="text-xs text-slate-500">Joined</dt><dd>{day(p.createdAt)}</dd></div>
              <div><dt className="text-xs text-slate-500">Last sign-in</dt><dd>{moment(p.lastLoginAt)}</dd></div>
              <div><dt className="text-xs text-slate-500">Email confirmed</dt><dd>{p.emailVerifiedAt ? 'Yes' : 'No'}</dd></div>
              {p.institution && <div className="col-span-2"><dt className="text-xs text-slate-500">Institution</dt><dd>{p.institution}</dd></div>}
            </dl>
          </div>

          {!isSelf && (
            <div className="flex shrink-0 flex-wrap gap-2">
              {p.status === 'SUSPENDED' ? (
                <button className="btn-primary" onClick={() => setDialog('reactivate')}>Reactivate</button>
              ) : (
                <button
                  className="btn-secondary !border-red-200 !text-red-700 hover:!bg-red-50"
                  disabled={isAdmin}
                  title={isAdmin ? 'Remove their admin access first' : undefined}
                  onClick={() => setDialog('suspend')}
                >
                  Suspend
                </button>
              )}
            </div>
          )}
        </div>

        {p.alsoNightklass && (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
            This person also uses Nightklass with the same account. Suspending them blocks both.
          </p>
        )}
      </section>

      {/* Admin access: owners only */}
      {me.role === 'OWNER' && !isSelf && p.status === 'ACTIVE' && (
        <Section title="Admin access">
          <p className="text-sm text-slate-600">
            {p.kwikevalAdmin
              ? p.kwikevalAdmin.role === 'OWNER'
                ? 'Owner: can use the admin console and give or remove admin access.'
                : 'Admin: can use the admin console, but cannot give or remove admin access.'
              : 'No admin access. Their own lecturer or student account is not affected either way.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {p.kwikevalAdmin?.role !== 'ADMIN' && (
              <button className="btn-secondary" onClick={() => setDialog('grant-admin')}>
                {p.kwikevalAdmin ? 'Change to admin' : 'Make admin'}
              </button>
            )}
            {p.kwikevalAdmin?.role !== 'OWNER' && (
              <button className="btn-secondary" onClick={() => setDialog('grant-owner')}>Make owner</button>
            )}
            {p.kwikevalAdmin && (
              <button className="btn-secondary !text-red-700" onClick={() => setDialog('revoke')}>Remove admin access</button>
            )}
          </div>
        </Section>
      )}

      {p.kind === 'lecturer' ? (
        <>
          <Section title="AI use">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div><dt className="text-xs text-slate-500">Last 30 days</dt><dd className="text-xl font-semibold">{usd(p.ai.costUsd30d)}</dd></div>
              <div><dt className="text-xs text-slate-500">Requests, 30 days</dt><dd className="text-xl font-semibold">{p.ai.calls30d.toLocaleString()}</dd></div>
              <div><dt className="text-xs text-slate-500">Tokens, 30 days</dt><dd className="text-xl font-semibold">{p.ai.tokens30d.toLocaleString()}</dd></div>
              <div><dt className="text-xs text-slate-500">All time</dt><dd className="text-xl font-semibold">{usd(p.ai.costUsdAllTime)}</dd></div>
            </dl>
          </Section>

          <Section title={`Classes (${p.classes.length})`}>
            {p.classes.length === 0 ? <p className="text-sm text-slate-500">No classes yet.</p> : (
              <ul className="divide-y divide-slate-50">
                {p.classes.map(c => (
                  <li key={c.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                    <Link href={`/admin/classes/${c.id}`} className="font-medium text-slate-900 hover:text-violet-700">
                      {c.title}{c.courseCode && <span className="ml-2 font-normal text-slate-500">{c.courseCode}</span>}
                    </Link>
                    <span className="shrink-0 text-slate-500">
                      {c._count.enrollments} students · {c._count.assessments} tests{!c.joiningOpen && ' · joining closed'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Recent tests">
            {p.tests.length === 0 ? <p className="text-sm text-slate-500">No tests yet.</p> : (
              <ul className="divide-y divide-slate-50">
                {p.tests.map(t => (
                  <li key={t.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                    <span className="min-w-0">
                      <span className="font-medium text-slate-900">{t.title}</span>
                      <span className="ml-2 text-slate-500">{t.course.title}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-slate-500">
                      {t.lockedAt && <Pill value="SUSPENDED" label="Locked" />}
                      <Pill value={t.status === 'DRAFT' ? 'INACTIVE' : 'ACTIVE'} label={t.status === 'DRAFT' ? (t._count.attempts ? 'Unpublished' : 'Draft') : 'Published'} />
                      {t._count.attempts} attempts
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      ) : (
        <>
          <Section title={`Classes (${p.enrollments.length})`}>
            {p.enrollments.length === 0 ? <p className="text-sm text-slate-500">Not in any class.</p> : (
              <ul className="divide-y divide-slate-50">
                {p.enrollments.map(e => (
                  <li key={e.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                    <Link href={`/admin/classes/${e.course.id}`} className="font-medium text-slate-900 hover:text-violet-700">
                      {e.course.title}
                      {e.course.teacher && <span className="ml-2 font-normal text-slate-500">{e.course.teacher.name}</span>}
                    </Link>
                    <span className="flex shrink-0 items-center gap-2 text-slate-500">
                      <Pill value={e.status} label={e.status === 'ACTIVE' ? 'In class' : e.status === 'PENDING' ? 'Waiting for approval' : 'Removed'} />
                      {day(e.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Recent tests taken">
            {p.attempts.length === 0 ? <p className="text-sm text-slate-500">No tests taken yet.</p> : (
              <ul className="divide-y divide-slate-50">
                {p.attempts.map(a => (
                  <li key={a.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                    <span className="min-w-0">
                      <span className="font-medium text-slate-900">{a.assessment.title}</span>
                      <span className="ml-2 text-slate-500">{a.assessment.course.title}</span>
                    </span>
                    <span className="shrink-0 text-slate-500">
                      {ATTEMPT[a.status] ?? a.status}
                      {a.percentageScore != null && a.status === 'GRADED' && ` · ${Math.round(a.percentageScore)}%`}
                      {' · '}{moment(a.submittedAt ?? a.startedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}

      {dialog === 'suspend' && (
        <ReasonDialog
          title={`Suspend ${p.name}?`}
          intro={<>They are signed out everywhere at once and can&rsquo;t sign in until reactivated. Their classes, tests and results are kept.{p.alsoNightklass && ' This also blocks their Nightklass account.'}</>}
          confirmLabel="Suspend"
          danger
          onConfirm={setStatus('SUSPENDED')}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'reactivate' && (
        <ReasonDialog title={`Reactivate ${p.name}?`} intro="They can sign in again straight away." confirmLabel="Reactivate" onConfirm={setStatus('ACTIVE')} onClose={() => setDialog(null)} />
      )}
      {dialog === 'grant-admin' && (
        <ReasonDialog title={`Make ${p.name} an admin?`} intro="They can open the admin console, look up people and classes, and suspend accounts. They cannot give anyone admin access." confirmLabel="Make admin" onConfirm={setAccess('ADMIN')} onClose={() => setDialog(null)} />
      )}
      {dialog === 'grant-owner' && (
        <ReasonDialog title={`Make ${p.name} an owner?`} intro="Owners can do everything admins can, and can also give and remove admin access, including yours." confirmLabel="Make owner" onConfirm={setAccess('OWNER')} onClose={() => setDialog(null)} />
      )}
      {dialog === 'revoke' && (
        <ReasonDialog title={`Remove ${p.name}'s admin access?`} intro="They lose the admin console immediately. Their own KwikEval account keeps working." confirmLabel="Remove access" danger onConfirm={setAccess('NONE')} onClose={() => setDialog(null)} />
      )}
    </div>
  )
}
