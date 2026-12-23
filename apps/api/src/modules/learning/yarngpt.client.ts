import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

const BASE = 'https://api.yarngpt.ai/api/v1'
const MAX_AUDIO_BYTES = 40 * 1024 * 1024
// A wait this long is worth telling students about; shorter ones just slow the queue
const LONG_WAIT_MS = 10 * 60_000
const SLIPS_BEFORE_DOWN = 3

/** Why the voice cannot record right now. The phone's voice reads instead. */
export type VoiceOutage = 'not_configured' | 'down' | 'out_of_credit' | 'busy'

export class YarnGptError extends Error {
  constructor(
    message: string,
    /** True when the same request may work later. False when this text will never be accepted. */
    readonly retry: boolean,
    /** How long the service asked us to wait. */
    readonly waitMs = 0,
  ) {
    super(message)
  }
}

export type JobState =
  | { state: 'running' }
  | { state: 'done'; audioUrl: string }
  | { state: 'failed'; message: string }

type ErrorBody = {
  error?: { code?: string; message?: string; trace_id?: string; details?: { retry_after_seconds?: number } }
}

/**
 * YarnGPT text-to-speech (Nigerian voices). Jobs are asynchronous: create one, then
 * poll its status for a short-lived audio link. Only a real outage stops everyone: one slow
 * or refused request is retried by the recorder and no student notices.
 */
@Injectable()
export class YarnGptClient {
  private readonly logger = new Logger(YarnGptClient.name)
  private blockedUntil = 0
  private blockedReason: VoiceOutage | null = null
  private slips = 0
  /** Requests are held until then, without telling students the voice is off. */
  private restUntil = 0

  constructor(private readonly config: ConfigService) {}

  private get key() {
    return this.config.get<string>('YARNGPT_API_KEY', '')
  }

  /** Null when the voice can be used now. */
  outage(): VoiceOutage | null {
    if (!this.key) return 'not_configured'
    return Date.now() < this.blockedUntil ? this.blockedReason : null
  }

  /** Whether to send anything at this moment. */
  resting() {
    return !!this.outage() || Date.now() < this.restUntil
  }

  private block(reason: VoiceOutage, ms: number) {
    this.blockedUntil = Date.now() + ms
    this.blockedReason = reason
    this.logger.warn(`event=yarngpt_unavailable reason=${reason} retryInSeconds=${Math.round(ms / 1000)}`)
  }

  private slip(message: string): never {
    this.slips++
    if (this.slips >= SLIPS_BEFORE_DOWN)
      this.block('down', Math.min(10 * 60_000, 60_000 * 2 ** (this.slips - SLIPS_BEFORE_DOWN)))
    throw new YarnGptError(message, true)
  }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (this.resting()) throw new YarnGptError('Waiting for the voice service', true)
    let res: Response
    let body: (T & ErrorBody) | null
    try {
      res = await fetch(`${BASE}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(30_000),
      })
      body = (await res.json().catch(() => null)) as (T & ErrorBody) | null
    } catch (error) {
      return this.slip(`YarnGPT unreachable: ${error instanceof Error ? error.message : error}`)
    }
    if (res.ok && body) {
      this.slips = 0
      return body
    }
    const code = body?.error?.code ?? `HTTP_${res.status}`
    const route = path.split('/')[1]
    this.logger.error(`event=yarngpt_error route=${route} http=${res.status} code=${code} trace=${body?.error?.trace_id ?? '-'}`)
    if (res.status === 401 || res.status === 403) {
      this.block('not_configured', LONG_WAIT_MS)
      throw new YarnGptError(code, true, LONG_WAIT_MS)
    }
    if (res.status === 402) {
      this.block('out_of_credit', 30 * 60_000)
      throw new YarnGptError(code, true, 30 * 60_000)
    }
    if (res.status === 429) {
      const seconds = Number(res.headers.get('retry-after')) || Number(body?.error?.details?.retry_after_seconds) || 20
      const wait = Math.min(seconds * 1000, 24 * 3_600_000)
      if (wait > LONG_WAIT_MS) this.block('busy', wait)
      else this.restUntil = Date.now() + wait
      throw new YarnGptError(code, true, wait)
    }
    if (res.status >= 500 || res.ok) return this.slip(code)
    // The first request with this key is still being accepted
    if (res.status === 409 && code === 'ALREADY_EXISTS') throw new YarnGptError(code, true)
    // This text or voice was refused, which says nothing about the next one
    throw new YarnGptError(code, false)
  }

  /** Starts a job. The idempotency key makes a retried request bill only once. */
  async createJob(text: string, voice: string, idempotencyKey: string): Promise<string> {
    const body = await this.call<{ job_id?: string }>('/tts', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ text, output_format: 'mp3', voice }),
    })
    if (!body.job_id) throw new YarnGptError('No job was returned', true)
    return body.job_id
  }

  async jobState(jobId: string): Promise<JobState> {
    let body: { status: string; audio_url?: string; user_message?: string }
    try {
      body = await this.call(`/status/${encodeURIComponent(jobId)}`)
    } catch (error) {
      if (error instanceof YarnGptError && !error.retry) return { state: 'failed', message: error.message }
      throw error
    }
    if (body.status === 'completed' && body.audio_url) return { state: 'done', audioUrl: body.audio_url }
    if (body.status === 'failed' || body.status === 'cancelled')
      return { state: 'failed', message: body.user_message ?? 'The voice service could not make this audio' }
    return { state: 'running' }
  }

  /** Downloads finished audio from YarnGPT's signed link, which lasts about an hour. */
  async download(url: string): Promise<Buffer> {
    if (!/^https:\/\//.test(url)) throw new YarnGptError('Unexpected audio link', false)
    let buffer: Buffer
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      if (Number(res.headers.get('content-length') ?? 0) > MAX_AUDIO_BYTES) throw new YarnGptError('Audio file too large', false)
      buffer = Buffer.from(await res.arrayBuffer())
    } catch (error) {
      if (error instanceof YarnGptError) throw error
      throw new YarnGptError(`Audio download failed: ${error instanceof Error ? error.message : error}`, true)
    }
    if (buffer.length > MAX_AUDIO_BYTES) throw new YarnGptError('Audio file too large', false)
    if (!buffer.length) throw new YarnGptError('Audio file was empty', true)
    return buffer
  }
}
