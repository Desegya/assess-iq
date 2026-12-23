'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Icon } from '@/components/product/Icon'
import { useApi } from '@/hooks/use-api'
import type { Access } from './premium'

export interface Allowance {
  limit: number
  left: number
  premium: boolean
}

/** Null while unknown or unlimited; the server still has the final say when a course is added. */
export function useCourseAllowance(): Allowance | null {
  const api = useApi()
  const [allowance, setAllowance] = useState<Allowance | null>(null)
  useEffect(() => {
    api
      .get<Access & { tier?: string }>('/billing/access')
      .then(({ limits, used, tier }) => {
        const limit = limits?.courses
        if (typeof limit === 'number')
          setAllowance({ limit, left: Math.max(0, limit - (used?.courses ?? 0)), premium: tier === 'PREMIUM' })
      })
      .catch(() => undefined)
  }, [api])
  return allowance
}

/** Says where the learner stands before they fill in a form, not after. */
export function CourseAllowanceNote({ allowance }: { allowance: Allowance | null }) {
  if (!allowance) return null
  const { limit, left, premium } = allowance
  const courses = (n: number) => `${n} course${n === 1 ? '' : 's'}`
  if (left > 0)
    return (
      <p className="mb-5 text-sm text-slate-600">
        You can add {left} more {left === 1 ? 'course' : 'courses'}
        {premium ? '.' : ' on the free plan. '}
        {!premium && (
          <Link href="/premium" className="font-semibold text-violet-700 hover:underline">
            Add more with Premium
          </Link>
        )}
      </p>
    )
  return (
    <section aria-label="Course limit" className="card mb-6 flex flex-wrap items-center gap-4 !border-violet-600 p-5">
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-100 text-violet-700">
        <Icon name="book" />
      </span>
      <div className="min-w-[14rem] flex-1">
        <h2 className="font-semibold text-slate-900">
          {premium ? `Your pass covers ${courses(limit)}` : `You’ve used your ${limit} free ${limit === 1 ? 'course' : 'courses'}`}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {premium
            ? 'Remove one you no longer need to add another.'
            : 'Everything you’ve added stays yours. Get Premium to add the rest of your semester.'}
        </p>
      </div>
      {!premium && (
        <Link href="/premium" className="btn-primary">
          See Premium
        </Link>
      )}
    </section>
  )
}
