export type Limits = Record<string, number | null>
export type PlanId = 'MONTH' | 'SEMESTER'

export interface Plan {
  id: PlanId
  name: string
  priceNgn: number
  days: number
}
export interface Plans {
  benefits?: Limits
  freeBenefits?: Limits
  aiMultiplier?: number | null
  salesPaused?: boolean
  paymentsEnabled: boolean
  plans: Plan[]
}
export interface Quote {
  reference: string
  plan: PlanId
  baseAmountKobo: number
  amountKobo: number
  discountKobo: number
  /** The discount is for joining through a friend, not from a code */
  friendDiscount?: boolean
  days: number
  benefits: Limits
  expiresAt: string
}
export type Catalogue = Record<string, { label: string; unit: string; period: string }>
export interface Access {
  catalogue: Catalogue
  limits: Limits
  used: Record<string, number>
}
export interface Me {
  premium: boolean
  premiumUntil: string | null
  /** Off the first pass for someone a friend invited */
  friendDiscountPercent?: number | null
  payments: {
    reference: string
    plan: PlanId
    amountKobo: number
    status: string
    paidAt: string | null
    createdAt: string
  }[]
}

export const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`
export const date = (iso: string) =>
  new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' })
export const perDay = (plan: Plan) => naira(Math.ceil(plan.priceNgn / plan.days))

export function voiceLessons(lessons: number | null | undefined) {
  if (lessons === undefined) return ''
  if (lessons === null) return 'Every lesson'
  if (lessons === 0) return 'Not included'
  return `${lessons} new lesson${lessons === 1 ? '' : 's'} a month`
}

/** Phone downloads stay out of sight until there is an app to download to. */
export const visibleLimits = (limits: Limits) =>
  Object.entries(limits).filter(([key]) => key !== 'offlineCourses')

export function limitText(key: string, limit: number | null, catalogue: Catalogue) {
  if (limit === null) return 'Unlimited'
  const meta = catalogue[key]
  const amount = meta?.unit === 'bytes' ? `${(limit / 1048576).toLocaleString()} MB` : limit.toLocaleString()
  return `${amount}${meta?.period === 'day' ? ' a day' : meta?.period === 'month' ? ' a month' : ''}`
}

export const daysLeft = (until: string) =>
  Math.max(0, Math.ceil((new Date(until).getTime() - Date.now()) / 86_400_000))
