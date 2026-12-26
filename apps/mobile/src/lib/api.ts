import { randomUUID } from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import { needAi } from './ai-permission'
import { usesAi } from './ai-use'
import { API_URL } from './config'
import { box, offlineState, setOffline } from './offline'
import type { SyncResult, Work } from './offline-core'
import { ApiError, Session, readError } from './session'

let signedOut = () => {}
export const onSignedOut = (listener: () => void) => void (signedOut = listener)

export const session = new Session({
  apiUrl: API_URL,
  newId: () => randomUUID(),
  fetch: (...args) => fetch(...args),
  onSignedOut: () => signedOut(),
  store: {
    get: (key) => SecureStore.getItemAsync(key),
    set: (key, value) => SecureStore.setItemAsync(key, value),
    remove: (key) => SecureStore.deleteItemAsync(key),
  },
})

const NO_CONNECTION = 'No connection. Check your internet and try again.'
const isOffline = (error: unknown) => error instanceof ApiError && error.offline
/** A phone can be "connected" with nothing coming through; do not wait long if there is a saved copy. */
const PATIENCE_MS = 8000
const hurry = <T>(work: Promise<T>) => {
  let timer: ReturnType<typeof setTimeout>
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ApiError(NO_CONNECTION, 0)), PATIENCE_MS)
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

/** Every request reports whether the internet is there, so the whole app agrees. */
async function online<T>(work: Promise<T>) {
  try {
    const value = await work
    setOffline({ offline: false })
    return value
  } catch (error) {
    setOffline({ offline: isOffline(error) })
    throw error
  }
}

let sending: Promise<void> | null = null
/** Sends finished work in order. Safe to call at any time; quiet when offline. */
export function sendWork(): Promise<void> {
  sending ??= (async () => {
    const mine = box
    let size = 100
    while (mine && mine === box && mine.queue.length) {
      const actions = mine.queue.slice(0, size)
      try {
        const { results } = await online(
          hurry(
            session.request<{ results: SyncResult[] }>('/offline/sync', {
              method: 'POST',
              body: { sentAt: new Date().toISOString(), actions },
            }),
          ),
        )
        mine.settle(results)
        if (results.some((r) => r.status === 'failed')) break
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 400) break
        // Something in this batch can never be accepted. Find it, and let the rest through
        if (size === 1) mine.settle([{ id: actions[0]!.id, status: 'dropped' }])
        size = 1
      }
    }
    if (mine === box) setOffline()
  })().finally(() => (sending = null))
  return sending
}

let recorded = () => {}
export const onRecorded = (listener: () => void) => void (recorded = listener)
/** Records finished study on the phone first, then sends it. Works the same with no internet. */
export function record(work: Work) {
  if (!box) throw new ApiError('Please sign in again.', 401)
  box.add(work)
  setOffline()
  void sendWork()
  recorded()
}

async function get<T>(path: string): Promise<T> {
  const mine = box
  // Send first, so the answer already includes it
  if (mine?.queue.length && !offlineState().offline) await sendWork()
  const request = session.request<T>(path)
  try {
    const value = await online(mine?.has(path) ? hurry(request) : request)
    if (mine !== box) return value
    mine?.remember(path, value)
    if (mine?.queue.length) void sendWork()
    return mine ? mine.overlay(path, value) : value
  } catch (error) {
    if (!isOffline(error)) throw error
    const saved = mine === box ? mine?.answer(path) : undefined
    if (saved !== undefined) return saved as T
    if (path.endsWith('/lesson'))
      throw new ApiError(
        'This lesson isn’t saved on this device. Connect to the internet to open it.',
        0,
      )
    throw error
  }
}

async function send<T>(method: string, path: string, body?: unknown) {
  if (usesAi(method, path, body)) await needAi()
  return online(session.request<T>(path, { method, body }))
}
export const api = {
  get,
  post: <T>(path: string, body: unknown = {}) => send<T>('POST', path, body),
  put: <T>(path: string, body: unknown = {}) => send<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown) => send<T>('PATCH', path, body),
  del: <T>(path: string, body?: unknown) => send<T>('DELETE', path, body),
}

/** For sign-in, sign-up and password reset, before there is a session. */
export async function publicPost<T>(path: string, body: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new ApiError(NO_CONNECTION, 0)
  }
  if (!res.ok) throw await readError(res)
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Try again.'

export const timeZone = () =>
  encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Lagos')
