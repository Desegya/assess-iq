import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createHmac, timingSafeEqual } from 'crypto'

const BASE = 'https://api.paystack.co'

export interface PaystackTransaction {
  reference: string
  /** success, failed, abandoned, ongoing, pending, processing, queued, reversed */
  status: string
  /** In kobo */
  amount: number
  currency: string
  channel: string | null
  paidAt: string | null
}

/** Minimal Paystack REST client: one-off transactions and webhook signatures only. */
@Injectable()
export class PaystackClient {
  private readonly logger = new Logger(PaystackClient.name)
  constructor(private readonly config: ConfigService) {}

  private get secret() {
    return this.config.get<string>('PAYSTACK_SECRET_KEY', '')
  }

  isConfigured() {
    return !!this.secret
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!this.isConfigured()) throw new ServiceUnavailableException("Payments aren't switched on yet. Please try again later.")
    let res: Response
    try {
      res = await fetch(`${BASE}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${this.secret}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(15_000),
      })
    } catch (error) {
      this.logger.error(`event=paystack_unreachable path=${path} error=${error instanceof Error ? error.message : error}`)
      throw new ServiceUnavailableException("We couldn't reach the payment provider. Please try again in a moment.")
    }
    const body = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null
    if (!res.ok || !body?.status || body.data === undefined) {
      this.logger.error(`event=paystack_error path=${path} http=${res.status} message=${body?.message ?? 'none'}`)
      throw new ServiceUnavailableException("The payment provider didn't accept the request. Please try again.")
    }
    return body.data
  }

  async initialize(input: {
    email: string
    amountKobo: number
    reference: string
    callbackUrl: string
    metadata: Record<string, unknown>
  }): Promise<{ authorizationUrl: string }> {
    const data = await this.request<{ authorization_url: string }>('/transaction/initialize', {
      method: 'POST',
      body: JSON.stringify({
        email: input.email,
        amount: input.amountKobo,
        currency: 'NGN',
        reference: input.reference,
        callback_url: input.callbackUrl,
        metadata: input.metadata,
      }),
    })
    return { authorizationUrl: data.authorization_url }
  }

  async verify(reference: string): Promise<PaystackTransaction> {
    const d = await this.request<{
      reference: string
      status: string
      amount: number
      currency: string
      channel?: string | null
      paid_at?: string | null
    }>(`/transaction/verify/${encodeURIComponent(reference)}`)
    return {
      reference: d.reference,
      status: d.status,
      amount: d.amount,
      currency: d.currency,
      channel: d.channel ?? null,
      paidAt: d.paid_at ?? null,
    }
  }

  /** Paystack signs each webhook body with HMAC-SHA512 of the secret key. */
  isValidSignature(rawBody: Buffer | undefined, signature: string | undefined) {
    if (!this.isConfigured() || !rawBody || !signature || !/^[0-9a-f]{128}$/i.test(signature)) return false
    const expected = createHmac('sha512', this.secret).update(rawBody).digest()
    return timingSafeEqual(expected, Buffer.from(signature, 'hex'))
  }
}
