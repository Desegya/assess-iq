'use client'

import { PRIVACY_NOTICE_VERSION } from '@/lib/privacy'
import { useState } from 'react'
import { Icon } from '@/components/product/Icon'
import { useRouter } from 'next/navigation'
import { useAuth, type AuthUser } from '@/contexts/auth-context'

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1'

interface RegisterResponse {
  accessToken: string
  refreshToken: string
  expiresIn: number
  user: AuthUser
}

export function RegisterForm() {
  const router = useRouter()
  const { login } = useAuth()

  const [showPassword, setShowPassword] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' })
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  function set(field: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => ({ ...f, [field]: e.target.value }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (form.password !== form.confirm) {
      setError('Passwords do not match')
      return
    }
    setError(null)
    setLoading(true)

    try {
      const res = await fetch(`${API_URL}/auth/register-student`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          email: form.email,
          password: form.password,
          privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
        }),
      })

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string | string[] }
        const message = Array.isArray(body.message) ? body.message[0] : body.message
        throw new Error(message ?? 'Registration failed')
      }

      const data = (await res.json()) as RegisterResponse
      login(data.user, data.accessToken, data.refreshToken, data.expiresIn)
      router.push('/onboarding')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <div className="mb-8">
        <p className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-[.12em] text-violet-700">
          <Icon name="spark" className="h-4 w-4" />
          Your study space
        </p>
        <h1 className="font-heading text-2xl font-bold text-slate-900">Create your account</h1>
        <p className="text-slate-500 text-sm mt-1.5">
          No school or organisation needed — just you and your goals.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3"
          >
            {error}
          </div>
        )}

        <div>
          <label htmlFor="name" className="block text-sm font-medium text-slate-700 mb-1.5">
            Full name
          </label>
          <input
            id="name"
            autoComplete="name"
            type="text"
            required
            value={form.name}
            onChange={set('name')}
            placeholder="Amaka Obi"
            disabled={loading}
            className="input-base"
          />
        </div>

        <div>
          <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1.5">
            Email address
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={form.email}
            onChange={set('email')}
            placeholder="amaka@example.com"
            disabled={loading}
            className="input-base"
          />
        </div>

        <div>
          <label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-1.5">
            Password <span className="text-slate-400 font-normal">(min 8 characters)</span>
          </label>
          <input
            id="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            required
            minLength={8}
            value={form.password}
            onChange={set('password')}
            placeholder="••••••••"
            disabled={loading}
            className="input-base"
          />
        </div>

        <div>
          <label htmlFor="confirm" className="block text-sm font-medium text-slate-700 mb-1.5">
            Confirm password
          </label>
          <input
            id="confirm"
            autoComplete="new-password"
            type={showPassword ? 'text' : 'password'}
            required
            value={form.confirm}
            onChange={set('confirm')}
            placeholder="••••••••"
            disabled={loading}
            className="input-base"
          />
        </div>

        <button
          type="button"
          onClick={() => setShowPassword((value) => !value)}
          aria-pressed={showPassword}
          className="inline-flex min-h-11 items-center gap-2 text-xs font-medium text-slate-500 hover:text-violet-700"
        >
          <Icon name={showPassword ? 'eyeOff' : 'eye'} className="h-4 w-4" />
          {showPassword ? 'Hide password' : 'Show password'}
        </button>

        <label className="flex items-start gap-3 text-sm text-slate-600">
          <input type="checkbox" required className="mt-1" name="privacy" />
          <span>
            I agree to the{' '}
            <a href="/terms" target="_blank" className="font-medium text-violet-700 underline">
              terms of use
            </a>{' '}
            and have read the{' '}
            <a href="/privacy" target="_blank" className="font-medium text-violet-700 underline">
              privacy notice
            </a>
            , including how AI features use my notes and answers. If I am under 18, a parent or guardian has
            agreed to me using Nightklass.
          </span>
        </label>

        <button type="submit" disabled={loading} className="btn-primary w-full mt-2">
          {loading ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className="text-center text-sm text-slate-500 mt-6">
        Already have an account?{' '}
        <a
          href="/login"
          className="text-violet-600 hover:text-violet-700 font-semibold transition-colors"
        >
          Sign in
        </a>
      </p>
    </div>
  )
}
