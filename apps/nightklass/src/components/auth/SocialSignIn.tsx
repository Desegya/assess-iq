'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth, type AuthUser } from '@/contexts/auth-context'
import { PRIVACY_NOTICE_VERSION } from '@/lib/privacy'
import { hasSocial, type SocialProof } from '@/lib/social'
import { inviteCode } from '@/lib/invite'
import { Agreement } from './Agreement'
import { SocialButtons } from './SocialButtons'

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1'

interface Session {
  accessToken: string
  refreshToken: string
  expiresIn: number
  created: boolean
  user: AuthUser
}
interface Refusal {
  code?: string
  email?: string
  message?: string | string[]
}

/** Google and Apple above the normal form. Signs in, or signs up after asking for agreement. */
export function SocialSignIn() {
  const router = useRouter()
  const params = useSearchParams()
  const { login } = useAuth()
  const [ask, setAsk] = useState<{
    what: 'NEW_ACCOUNT' | 'PASSWORD_REQUIRED'
    proof: SocialProof
    email: string
  } | null>(null)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!hasSocial) return null

  async function send(proof: SocialProof, extra: object = {}) {
    setBusy(true)
    setError('')
    try {
      const res = await fetch(`${API_URL}/auth/social`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...proof, ...extra }),
      }).catch(() => {
        throw new Error('No connection. Check your internet and try again.')
      })
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as Refusal
        if (body.code === 'NEW_ACCOUNT' || body.code === 'PASSWORD_REQUIRED') {
          setAsk({ what: body.code, proof, email: body.email ?? '' })
          setBusy(false)
          return
        }
        const message = Array.isArray(body.message) ? body.message[0] : body.message
        throw new Error(message ?? 'That did not work. Please try again.')
      }
      const data = (await res.json()) as Session
      login(data.user, data.accessToken, data.refreshToken, data.expiresIn)
      const back = params.get('redirect')
      // Only ever somewhere on this site
      router.push(
        data.created ? '/onboarding' : back && /^\/(?!\/|\\)/.test(back) ? back : '/dashboard',
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setBusy(false)
    }
  }

  const problem = error && (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
    >
      {error}
    </div>
  )
  if (ask)
    return (
      <form
        className="mb-6 space-y-4 rounded-2xl border border-violet-200 bg-violet-50 p-5"
        onSubmit={(e) => {
          e.preventDefault()
          void send(
            ask.proof,
            ask.what === 'NEW_ACCOUNT'
              ? { privacyNoticeVersion: PRIVACY_NOTICE_VERSION, referralCode: inviteCode() }
              : { password },
          )
        }}
      >
        <h2 className="font-semibold text-slate-900">
          {ask.what === 'NEW_ACCOUNT' ? 'You’re new here. Welcome!' : 'You already have an account'}
        </h2>
        <p className="break-words text-sm text-slate-600">
          {ask.what === 'NEW_ACCOUNT' ? (
            <>
              We’ll make a free account for <strong>{ask.email}</strong>.
            </>
          ) : (
            <>
              Enter the NightKlass password for <strong>{ask.email}</strong> once, and after this
              you can sign in with {ask.proof.provider === 'APPLE' ? 'Apple' : 'Google'}.
            </>
          )}
        </p>
        {problem}
        {ask.what === 'NEW_ACCOUNT' ? (
          <Agreement />
        ) : (
          <div>
            <label
              htmlFor="link-password"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              NightKlass password
            </label>
            <input
              id="link-password"
              type="password"
              autoComplete="current-password"
              required
              className="input-base"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <a
              href="/forgot-password"
              className="mt-1 inline-flex min-h-11 items-center text-xs font-medium text-violet-600 hover:text-violet-700"
            >
              I don’t remember it
            </a>
          </div>
        )}
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy
            ? 'One moment…'
            : ask.what === 'NEW_ACCOUNT'
              ? 'Create my account'
              : 'Connect and sign in'}
        </button>
        <button
          type="button"
          className="min-h-11 w-full text-sm font-medium text-slate-500 hover:text-violet-700"
          disabled={busy}
          onClick={() => {
            setAsk(null)
            setError('')
            setPassword('')
          }}
        >
          Go back
        </button>
      </form>
    )
  return (
    <div className="mb-6 space-y-5">
      {problem}
      <SocialButtons onProof={(proof) => void send(proof)} onError={setError} disabled={busy} />
      <div className="flex items-center gap-3 text-xs text-slate-500">
        <span className="h-px flex-1 bg-slate-200" />
        or use your email
        <span className="h-px flex-1 bg-slate-200" />
      </div>
    </div>
  )
}
