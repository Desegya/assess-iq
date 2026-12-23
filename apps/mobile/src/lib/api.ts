import { randomUUID } from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import { API_URL } from './config'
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

export const api = {
  get: <T>(path: string) => session.request<T>(path),
  post: <T>(path: string, body: unknown = {}) => session.request<T>(path, { method: 'POST', body }),
  patch: <T>(path: string, body: unknown) => session.request<T>(path, { method: 'PATCH', body }),
  del: <T>(path: string, body?: unknown) => session.request<T>(path, { method: 'DELETE', body }),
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
    throw new ApiError('No connection. Check your internet and try again.', 0)
  }
  if (!res.ok) throw await readError(res)
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Try again.'

export const timeZone = () =>
  encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Lagos')
