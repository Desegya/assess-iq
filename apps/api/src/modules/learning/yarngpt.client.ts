import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

const BASE = 'https://api.yarngpt.ai/api/v1'
const MAX_AUDIO_BYTES = 40 * 1024 * 1024

/** Why the premium voice cannot be used right now. The client falls back to the phone voice. */
export type VoiceOutage = 'not_configured' | 'down' | 'out_of_credit'

export class YarnGptError extends Error {
  constructor(
    message: string,
    /** True when retrying later may work; false when this text was rejected */
    readonly outage: VoiceOutage | null,
  ) {
    super(message)
  }
}

export type JobState =
  | { state: 'running' }
  | { state: 'done'; audioUrl: string }
  | { state: 'failed'; message: string }

/**
 * YarnGPT text-to-speech (Nigerian voices). Jobs are asynchronous: create one, then
 * poll its status for a short-lived audio link. A circuit breaker stops calls for a
 * while after an outage or when credit runs out, so learners fall back at once.
 */
@Injectable()
export class YarnGptClient {
  private readonly logger = new Logger(YarnGptClient.name)
  private blockedUntil = 0
  private blockedReason: VoiceOutage | null = null

  constructor(private readonly config: ConfigService) {}

  private get key() {
    return this.config.get<string>('YARNGPT_API_KEY', '')
  }

  /** The voice id from GET /voices; empty uses YarnGPT's default voice. */
  get voice() {
    return this.config.get<string>('YARNGPT_VOICE', '') || 'default'
  }

  /** Null when the voice can be tried now. */
  outage(): VoiceOutage | null {
    if (!this.key) return 'not_configured'
    if (Date.now() < this.blockedUntil) return this.blockedReason
    return null
  }

  private trip(reason: VoiceOutage, ms: number) {
    this.blockedUntil = Date.now() + ms
    this.blockedReason = reason
    this.logger.warn(`event=yarngpt_unavailable reason=${reason} retryInSeconds=${Math.round(ms / 1000)}`)
  }

  private untilNextUtcDay() {
    const now = new Date()
    return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime()
  }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const outage = this.outage()
    if (outage) throw new YarnGptError('Voice unavailable', outage)
    let res: Response
    try {
      res = await fetch(`${BASE}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(15_000),
      })
    } catch (error) {
      this.trip('down', 5 * 60_000)
      throw new YarnGptError(`YarnGPT unreachable: ${error instanceof Error ? error.message : error}`, 'down')
    }
    const body = (await res.json().catch(() => null)) as
      | (T & { error?: { code?: string; message?: string; user_message?: string; trace_id?: string } })
      | null
    if (res.ok && body) return body
    const code = body?.error?.code ?? `HTTP_${res.status}`
    this.logger.error(`event=yarngpt_error path=${path} http=${res.status} code=${code} trace=${body?.error?.trace_id ?? '-'}`)
    if (res.status === 401 || res.status === 403) {
      this.trip('not_configured', 30 * 60_000)
      throw new YarnGptError(code, 'not_configured')
    }
    if (res.status === 402 || res.status === 429) {
      this.trip('out_of_credit', res.status === 429 ? this.untilNextUtcDay() : 60 * 60_000)
      throw new YarnGptError(code, 'out_of_credit')
    }
    if (res.status >= 500) {
      this.trip('down', 5 * 60_000)
      throw new YarnGptError(code, 'down')
    }
    // 4xx for this text (too long, invalid voice): do not block everyone
    throw new YarnGptError(body?.error?.user_message ?? code, null)
  }

  /** Starts a job. The idempotency key makes a retried request bill only once. */
  async createJob(text: string, idempotencyKey: string): Promise<string> {
    const body = await this.call<{ job_id: string }>('/tts', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({
        text,
        output_format: 'mp3',
        ...(this.voice !== 'default' ? { voice: this.voice } : {}),
      }),
    })
    return body.job_id
  }

  async jobState(jobId: string): Promise<JobState> {
    const body = await this.call<{ status: string; audio_url?: string; user_message?: string }>(
      `/status/${encodeURIComponent(jobId)}`,
    )
    if (body.status === 'completed' && body.audio_url) return { state: 'done', audioUrl: body.audio_url }
    if (body.status === 'failed' || body.status === 'cancelled')
      return { state: 'failed', message: body.user_message ?? 'The voice service could not make this audio' }
    return { state: 'running' }
  }

  /** Downloads finished audio from YarnGPT's signed link, which lasts about an hour. */
  async download(url: string): Promise<Buffer> {
    if (!/^https:\/\//.test(url)) throw new YarnGptError('Unexpected audio link', null)
    const res = await fetch(url, { signal: AbortSignal.timeout(60_000) })
    if (!res.ok) throw new YarnGptError(`Audio download failed (${res.status})`, null)
    const length = Number(res.headers.get('content-length') ?? 0)
    if (length > MAX_AUDIO_BYTES) throw new YarnGptError('Audio file too large', null)
    const buffer = Buffer.from(await res.arrayBuffer())
    if (buffer.length > MAX_AUDIO_BYTES || buffer.length === 0) throw new YarnGptError('Audio file empty or too large', null)
    return buffer
  }
}
