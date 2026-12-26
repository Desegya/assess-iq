import { limitMessage, withoutSelling } from './limits.ts'
import { Multipart } from './multipart.ts'

export interface User {
  id: string
  name: string
  email: string
}
export interface Tokens {
  accessToken: string
  refreshToken: string
}
export interface Store {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
}

const REFRESH = 'nightklass.refreshToken'
const REQUEST = 'nightklass.refreshRequestId'
const USER = 'nightklass.user'

export class ApiError extends Error {
  readonly status: number
  /** Seconds the server asked us to wait, when it is busy. */
  readonly retryAfter: number | null
  /** Set when the server needs something more, e.g. PASSWORD_REQUIRED, with the account's email. */
  code?: string
  email?: string
  constructor(message: string, status: number, retryAfter: number | null = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.retryAfter = retryAfter
  }
  /** No reply at all, so the phone is probably offline. */
  get offline() {
    return this.status === 0
  }
}

/** Turns a failed reply into a sentence a student can act on. */
export async function readError(res: Response) {
  const body = (await res.json().catch(() => null)) as {
    message?: string | string[]
    code?: string
    email?: string
    feature?: string
    limit?: number
  } | null
  const message = Array.isArray(body?.message) ? body.message.join('. ') : body?.message
  const retryAfter = Number(res.headers.get('retry-after')) || null
  if (message) {
    const words =
      body?.code === 'FEATURE_LIMIT' && body.feature && body.limit != null
        ? limitMessage(body.feature, body.limit)
        : withoutSelling(message)
    return Object.assign(new ApiError(words, res.status, retryAfter), {
      code: body?.code,
      email: body?.email,
    })
  }
  return new ApiError(
    res.status >= 500
      ? 'NightKlass is having trouble. Try again in a moment.'
      : 'Something went wrong. Try again.',
    res.status,
    retryAfter,
  )
}

/**
 * Keeps one signed-in session. Refresh tokens are single use, so renewals never overlap, and the
 * request ID is saved before asking: if the reply is lost, the retry is recognised rather than
 * treated as a stolen token, which would sign the student out.
 */
export class Session {
  private access: string | null = null
  private renewing: Promise<string | null> | null = null
  /** Changes on sign-in and sign-out, so a slow renewal cannot bring an old account back. */
  private generation = 0
  private readonly options: {
    apiUrl: string
    store: Store
    newId: () => string
    fetch: typeof fetch
    onSignedOut: () => void
  }

  constructor(options: Session['options']) {
    this.options = options
  }

  /** The saved student, available without internet. */
  async restore(): Promise<User | null> {
    const { store } = this.options
    const [token, user] = await Promise.all([store.get(REFRESH), store.get(USER)])
    if (!token || !user) return null
    try {
      return JSON.parse(user) as User
    } catch {
      return null
    }
  }

  async start(user: User, tokens: Tokens) {
    const { store } = this.options
    this.generation++
    this.renewing = null
    this.access = tokens.accessToken
    await store.remove(REQUEST)
    await store.set(REFRESH, tokens.refreshToken)
    await store.set(USER, JSON.stringify({ id: user.id, name: user.name, email: user.email }))
  }

  async end() {
    const { store, apiUrl, fetch } = this.options
    const refreshToken = await store.get(REFRESH)
    const access = this.access
    await this.clear()
    // Best effort: signing out must work with no internet
    if (refreshToken && access)
      void fetch(`${apiUrl}/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access}` },
        body: JSON.stringify({ refreshToken }),
      }).catch(() => undefined)
  }

  private async clear() {
    this.generation++
    this.access = null
    this.renewing = null
    const { store } = this.options
    await Promise.all([REFRESH, REQUEST, USER].map((key) => store.remove(key)))
  }

  /** A usable token, or null when the student must sign in again. Throws when offline. */
  async token(): Promise<string | null> {
    return this.access ?? this.renew()
  }

  renew(): Promise<string | null> {
    if (!this.renewing) {
      const attempt = this.requestRenewal().finally(() => {
        if (this.renewing === attempt) this.renewing = null
      })
      this.renewing = attempt
    }
    return this.renewing
  }

  private async requestRenewal(): Promise<string | null> {
    const { store, apiUrl, newId, fetch, onSignedOut } = this.options
    const generation = this.generation
    const refreshToken = await store.get(REFRESH)
    if (!refreshToken) return null
    let requestId = await store.get(REQUEST)
    if (!requestId) {
      requestId = newId()
      await store.set(REQUEST, requestId)
    }
    let res: Response
    try {
      res = await fetch(`${apiUrl}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken, requestId }),
      })
    } catch {
      throw new ApiError('No connection. Check your internet and try again.', 0)
    }
    if (generation !== this.generation) return this.access
    if (res.status === 401) {
      await this.clear()
      onSignedOut()
      return null
    }
    if (!res.ok) throw await readError(res)
    const tokens = (await res.json()) as Tokens
    if (generation !== this.generation) return this.access
    // Save the new token before forgetting the request, so stopping in between is harmless
    await store.set(REFRESH, tokens.refreshToken)
    await store.remove(REQUEST)
    this.access = tokens.accessToken
    return tokens.accessToken
  }

  async request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const { apiUrl, fetch } = this.options
    const generation = this.generation
    const upload = init.body instanceof Multipart ? init.body : null
    const contentType = upload?.contentType ?? (init.body === undefined ? null : 'application/json')
    const body = upload?.body ?? (init.body === undefined ? undefined : JSON.stringify(init.body))
    const send = async (token: string | null) => {
      try {
        return await fetch(`${apiUrl}${path}`, {
          method: init.method ?? 'GET',
          headers: {
            ...(contentType ? { 'Content-Type': contentType } : {}),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body,
        })
      } catch {
        throw new ApiError('No connection. Check your internet and try again.', 0)
      }
    }
    const token = await this.token()
    if (!token) throw new ApiError('Please sign in again.', 401)
    let res = await send(token)
    if (res.status === 401) {
      // Another request may already have renewed it
      const fresh = this.access !== token && this.access ? this.access : await this.renew()
      if (!fresh) throw new ApiError('Please sign in again.', 401)
      res = await send(fresh)
    }
    if (generation !== this.generation) throw new ApiError('You signed out.', 401)
    if (!res.ok) throw await readError(res)
    const text = await res.text()
    return (text ? JSON.parse(text) : undefined) as T
  }
}
