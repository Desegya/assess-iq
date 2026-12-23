import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { YarnGptClient } from './yarngpt.client'

const reply = (status: number, body: object = {}, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers })
const refusal = (code: string) => ({ error: { code } })

describe('YarnGptClient', () => {
  let answer: () => Response
  let calls: number
  let yarn: YarnGptClient
  const job = () => yarn.createJob('Hello.', 'idera', 'key')
  beforeEach(() => {
    vi.useFakeTimers()
    calls = 0
    yarn = new YarnGptClient({ get: () => 'secret' } as never)
    vi.stubGlobal('fetch', async () => (calls++, answer()))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('waits only as long as asked after a rate limit, without telling students the voice is off', async () => {
    answer = () => reply(429, refusal('RATE_LIMITED'), { 'Retry-After': '20' })
    await expect(job()).rejects.toMatchObject({ retry: true, waitMs: 20_000 })
    expect(yarn.outage()).toBeNull()
    expect(yarn.resting()).toBe(true)
    await expect(job()).rejects.toMatchObject({ retry: true })
    expect(calls).toBe(1)
    vi.advanceTimersByTime(20_001)
    answer = () => reply(202, { job_id: 'j1' })
    expect(await job()).toBe('j1')
  })
  it('says so when the daily limit is reached', async () => {
    answer = () => reply(429, { error: { code: 'RATE_LIMITED', details: { retry_after_seconds: 7200 } } })
    await expect(job()).rejects.toMatchObject({ waitMs: 7_200_000 })
    expect(yarn.outage()).toBe('busy')
  })
  it('one slow or broken reply does not switch the voice off, but a run of them does', async () => {
    answer = () => reply(503, refusal('SERVICE_UNAVAILABLE'))
    await expect(job()).rejects.toMatchObject({ retry: true })
    await expect(job()).rejects.toMatchObject({ retry: true })
    expect(yarn.outage()).toBeNull()
    await expect(job()).rejects.toThrow()
    expect(yarn.outage()).toBe('down')
    vi.advanceTimersByTime(60_001)
    answer = () => reply(202, { job_id: 'j1' })
    await job()
    answer = () => reply(503)
    await expect(job()).rejects.toThrow()
    expect(yarn.outage()).toBeNull()
  })
  it('tells credit, key and text problems apart', async () => {
    answer = () => reply(400, refusal('TEXT_TOO_LONG'))
    await expect(job()).rejects.toMatchObject({ retry: false })
    expect(yarn.outage()).toBeNull()
    answer = () => reply(402, refusal('QUOTA_EXCEEDED'))
    await expect(job()).rejects.toMatchObject({ retry: true })
    expect(yarn.outage()).toBe('out_of_credit')
  })
  it('treats a lost job as failed, so it is made again', async () => {
    answer = () => reply(404, refusal('JOB_NOT_FOUND'))
    expect(await yarn.jobState('gone')).toEqual({ state: 'failed', message: 'JOB_NOT_FOUND' })
  })
})
