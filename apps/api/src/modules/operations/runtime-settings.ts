import { BadRequestException } from '@nestjs/common'

/**
 * Operator-adjustable switches. Each has an environment default; an OWNER can
 * override it at runtime (stored in runtime_settings) without a redeploy.
 */
export const SETTINGS = {
  'ai.paused': { env: 'AI_PAUSED', type: 'boolean', default: false },
  'ai.userDailyBudgetUsd': { env: 'AI_USER_DAILY_BUDGET_USD', type: 'number', default: 0.5, min: 0, max: 100 },
  'ai.adminDailyBudgetUsd': { env: 'AI_ADMIN_DAILY_BUDGET_USD', type: 'number', default: 5, min: 0, max: 500 },
  'ai.userDailyRequests': { env: 'AI_USER_DAILY_REQUESTS', type: 'number', default: 200, min: 0, max: 10000 },
  'ai.globalDailyBudgetUsd': { env: 'AI_GLOBAL_DAILY_BUDGET_USD', type: 'number', default: 25, min: 0, max: 10000 },
  // OPEN: every standalone learner; COHORT: only learners on the pilot allowlist.
  'exam.access': { env: 'EXAM_ACCESS', type: 'enum', values: ['OPEN', 'COHORT'], default: 'COHORT' },
  // Emergency brake: blocks new mock/paper starts; in-progress attempts can still be saved and submitted.
  'exam.newAttemptsPaused': { env: 'EXAM_NEW_ATTEMPTS_PAUSED', type: 'boolean', default: false },
  // Premium passes. A price change applies to new checkouts only; started ones keep their price.
  // Stops new purchases; payments already made still settle
  'billing.salesPaused': { env: 'BILLING_SALES_PAUSED', type: 'boolean', default: false },
  'billing.monthDays': { env: 'BILLING_MONTH_DAYS', type: 'number', default: 30, min: 7, max: 62 },
  'billing.monthPriceNgn': { env: 'BILLING_MONTH_PRICE_NGN', type: 'number', default: 1500, min: 100, max: 1_000_000 },
  'billing.semesterPriceNgn': { env: 'BILLING_SEMESTER_PRICE_NGN', type: 'number', default: 5000, min: 100, max: 1_000_000 },
  'billing.semesterDays': { env: 'BILLING_SEMESTER_DAYS', type: 'number', default: 120, min: 30, max: 366 },
  'ai.premiumDailyBudgetUsd': { env: 'AI_PREMIUM_DAILY_BUDGET_USD', type: 'number', default: 2, min: 0, max: 100 },
  'ai.premiumDailyRequests': { env: 'AI_PREMIUM_DAILY_REQUESTS', type: 'number', default: 1000, min: 0, max: 10000 },
  // Who gets new AI pictures in lessons. Saved pictures stay visible to every reader.
  'premium.lessonVisuals': {
    env: 'LESSON_VISUALS_ACCESS',
    type: 'enum',
    values: ['premium', 'all', 'allowlist', 'off'],
    default: 'premium',
  },
  // Premium (Nigerian) voice for lesson read-aloud. The shared cap counts characters recorded per calendar month (UTC).
  // About 1,000 characters is one minute of audio. Phone-voice read-aloud is free and unlimited.
  'voice.paused': { env: 'VOICE_PAUSED', type: 'boolean', default: false },
  // YarnGPT voice (GET /api/v1/voices). Changing it voices parts afresh, spending credit again.
  'voice.name': {
    env: 'YARNGPT_VOICE',
    type: 'enum',
    values: ['idera', 'zainab', 'osagie', 'femi', 'adaora', 'emma', 'regina', 'jude', 'chinenye', 'remi', 'umar', 'mary', 'adam', 'wura', 'tayo', 'nonso'],
    default: 'idera',
  },
  // New lessons each learner can have recorded a month. Recordings already made replay free for everyone.
  'voice.premiumMonthlyLessons': { env: 'VOICE_PREMIUM_MONTHLY_LESSONS', type: 'number', default: 4, min: 0, max: 10_000 },
  'voice.freeMonthlyLessons': { env: 'VOICE_FREE_MONTHLY_LESSONS', type: 'number', default: 0, min: 0, max: 10_000 },
  'voice.globalMonthlyChars': { env: 'VOICE_GLOBAL_MONTHLY_CHARS', type: 'number', default: 60_000, min: 0, max: 100_000_000 },
  // Refer and earn. Changes apply to purchases made afterwards; money already earned keeps its rate.
  // Off stops new invites, discounts and earnings. Money already earned can still be withdrawn.
  'referrals.enabled': { env: 'REFERRALS_ENABLED', type: 'boolean', default: false },
  'referrals.percent': { env: 'REFERRALS_PERCENT', type: 'number', default: 20, min: 0, max: 50 },
  'referrals.friendPercent': { env: 'REFERRALS_FRIEND_PERCENT', type: 'number', default: 10, min: 0, max: 50 },
  // How many of each friend's purchases earn: 1 is the first only
  'referrals.purchasesPerFriend': { env: 'REFERRALS_PURCHASES_PER_FRIEND', type: 'number', default: 1, min: 1, max: 100 },
  'referrals.holdDays': { env: 'REFERRALS_HOLD_DAYS', type: 'number', default: 14, min: 0, max: 90 },
  'referrals.minimumPayoutNgn': { env: 'REFERRALS_MINIMUM_PAYOUT_NGN', type: 'number', default: 1000, min: 100, max: 100_000 },
  // Study emails. Each kind starts off; every one carries a stop link.
  'email.reminders': { env: 'EMAIL_REMINDERS', type: 'boolean', default: false },
  'email.weekly': { env: 'EMAIL_WEEKLY', type: 'boolean', default: false },
  'email.monthly': { env: 'EMAIL_MONTHLY', type: 'boolean', default: false },
  'email.tips': { env: 'EMAIL_TIPS', type: 'boolean', default: false },
  // Hour of the day in Nigeria, 24-hour clock
  'email.reminderHour': { env: 'EMAIL_REMINDER_HOUR', type: 'number', default: 17, min: 6, max: 21 },
  // Leaves room in the email provider's own limit for password resets
  'email.dailyLimit': { env: 'EMAIL_DAILY_LIMIT', type: 'number', default: 80, min: 0, max: 1_000_000 },
  // Oldest app builds still allowed to connect. 0 allows all; older ones are asked to update.
  'app.minimumBuildAndroid': { env: 'APP_MINIMUM_BUILD_ANDROID', type: 'number', default: 0, min: 0, max: 1_000_000 },
  'app.minimumBuildIos': { env: 'APP_MINIMUM_BUILD_IOS', type: 'number', default: 0, min: 0, max: 1_000_000 },
} as const

export type SettingKey = keyof typeof SETTINGS
export type SettingValue = boolean | number | string

export function parseSetting(key: SettingKey, raw: unknown): SettingValue {
  const spec = SETTINGS[key] as {
    type: string
    min?: number
    max?: number
    values?: readonly string[]
  }
  if (spec.type === 'boolean') {
    if (typeof raw === 'boolean') return raw
    if (raw === 'true' || raw === '1') return true
    if (raw === 'false' || raw === '0') return false
  } else if (spec.type === 'number') {
    const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN
    const integral = key.endsWith('Days') || key.endsWith('Requests') || key.endsWith('Chars') || key.endsWith('Lessons') || key.startsWith('app.minimumBuild') || key.startsWith('referrals.') || key.startsWith('email.')
    if (Number.isFinite(n) && (!integral || Number.isSafeInteger(n)) && n >= spec.min! && n <= spec.max!) return n
  } else if (typeof raw === 'string' && spec.values!.includes(raw)) return raw
  throw new BadRequestException(`Invalid value for ${key}`)
}

export function environmentDefault(key: SettingKey, env: Record<string, string | undefined>) {
  const spec = SETTINGS[key]
  const raw = env[spec.env]
  if (raw === undefined || raw === '') return spec.default as SettingValue
  try {
    return parseSetting(key, raw)
  } catch {
    throw new Error(`${spec.env} has an invalid value`)
  }
}
