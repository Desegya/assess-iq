import assert from 'node:assert/strict'
import { Multipart } from './multipart.ts'
import { test } from 'node:test'
import { Session, type Store } from './session.ts'

const user = { id: 'u1', name: 'Ada Obi', email: 'ada@example.test' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

function setup(reply: (url: string, init: RequestInit) => Promise<Response> | Response) {
  const data = new Map<string, string>()
  const store: Store = {
    get: async (k) => data.get(k) ?? null,
    set: async (k, v) => void data.set(k, v),
    remove: async (k) => void data.delete(k),
  }
  let ids = 0
  let signedOut = 0
  const calls: { url: string; body: any; auth?: string }[] = []
  const make = () =>
    new Session({
      apiUrl: '',
      store,
      newId: () => `request-${++ids}`,
      onSignedOut: () => signedOut++,
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({
          url,
          body: init.body ? JSON.parse(init.body as string) : undefined,
          auth: (init.headers as Record<string, string>).Authorization,
        })
        return reply(url, init)
      }) as typeof fetch,
    })
  return { data, calls, make, signedOut: () => signedOut }
}
const saved = { accessToken: 'a1', refreshToken: 'r1' }

test('several expired requests share one renewal', async () => {
  const t = setup((url, init) => {
    if (url === '/auth/refresh') return json({ accessToken: 'a2', refreshToken: 'r2' })
    return (init.headers as any).Authorization === 'Bearer a2' ? json({ ok: true }) : json({}, 401)
  })
  const s = t.make()
  await s.start(user, saved)
  await Promise.all([s.request('/a'), s.request('/b'), s.request('/c')])
  assert.equal(t.calls.filter((c) => c.url === '/auth/refresh').length, 1)
  assert.equal(t.data.get('nightklass.refreshToken'), 'r2')
})

test('a lost reply is retried with the same request ID, even after a restart', async () => {
  let online = false
  const t = setup((url) => {
    if (!online) throw new TypeError('Network request failed')
    return url === '/auth/refresh'
      ? json({ accessToken: 'a2', refreshToken: 'r2' })
      : json({ ok: true })
  })
  await t.make().start(user, saved)
  await assert.rejects(t.make().request('/a'), { status: 0 })
  assert.equal(t.data.get('nightklass.refreshToken'), 'r1')
  online = true
  await t.make().request('/a')
  const ids = t.calls.filter((c) => c.url === '/auth/refresh').map((c) => c.body.requestId)
  assert.deepEqual(ids, ['request-1', 'request-1'])
  assert.equal(t.data.has('nightklass.refreshRequestId'), false)
})

test('being offline or a server fault never signs the student out', async () => {
  const t = setup(() => json({}, 503))
  await t.make().start(user, saved)
  const s = t.make()
  await assert.rejects(s.request('/a'), { status: 503 })
  assert.deepEqual(await s.restore(), user)
  assert.equal(t.signedOut(), 0)
})

test('an ended session clears the saved account', async () => {
  const t = setup(() => json({ message: 'Session expired' }, 401))
  await t.make().start(user, saved)
  const s = t.make()
  await assert.rejects(s.request('/a'), { status: 401 })
  assert.equal(await s.restore(), null)
  assert.equal(t.signedOut(), 1)
})

test('a slow renewal cannot bring back an account that signed out', async () => {
  let release = (_: Response) => {}
  const t = setup((url) =>
    url === '/auth/refresh' ? new Promise<Response>((r) => (release = r)) : json({ ok: true }),
  )
  await t.make().start(user, saved)
  const s = t.make()
  const pending = s.request('/a')
  while (!t.calls.length) await new Promise((r) => setTimeout(r, 1))
  await s.end()
  release(json({ accessToken: 'a2', refreshToken: 'r2' }))
  await assert.rejects(pending, { status: 401 })
  assert.equal(t.data.size, 0)
})

test('files are sent as they are, with their own content type', async () => {
  let sent: RequestInit | undefined
  const s = setup(() => json({ ok: true })).make()
  await s.start(user, saved)
  ;(s as any).options.fetch = async (_: string, init: RequestInit) => {
    sent = init
    return new Response('')
  }
  const upload = new Multipart({ name: 'a.txt', type: 'text/plain', bytes: new Uint8Array(3) })
  await s.request('/upload', { method: 'POST', body: upload })
  assert.equal(sent?.body, upload.body)
  assert.deepEqual(sent?.headers, {
    'Content-Type': upload.contentType,
    Authorization: 'Bearer a1',
  })
})
