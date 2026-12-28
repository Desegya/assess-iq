import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createHmac, timingSafeEqual } from 'crypto'

const BASE = 'https://api.paystack.co'

export interface PaystackTransaction {
  reference: string
  /** success, failed, abandoned, ongoing, pending, processing, queued, reversed */
  status: string
  /** In kobo: what the customer paid, including any Paystack fee passed on to them */
  amount: number
  /** In kobo: the price we asked for, before fees. Absent on some older events. */
  requestedAmount: number | null
  currency: string
  channel: string | null
  paidAt: string | null
}

export interface PaystackTransfer {
  /** success, failed, reversed, pending, otp, abandoned, blocked, rejected, received, processing */
  status: string
  amount: number
  transferCode: string | null
}

/**
 * Paystack answered and said no. Any other failure (timeout, outage, 5xx) leaves the outcome
 * unknown, which matters when money may have moved.
 */
export class PaystackRejected extends ServiceUnavailableException {
  constructor(
    readonly httpStatus: number,
    readonly reason: string,
  ) {
    super("The payment provider didn't accept the request. Please try again.")
  }
}

/** Minimal Paystack REST client: one-off transactions, transfers and webhook signatures. */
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
    const logged = path.split('?')[0] // queries can hold account numbers
    if (!this.isConfigured())
      throw new ServiceUnavailableException(
        "Payments aren't switched on yet. Please try again later.",
      )
    let res: Response
    try {
      res = await fetch(`${BASE}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${this.secret}`,
          'Content-Type': 'application/json',
          ...(init.headers ?? {}),
        },
        signal: AbortSignal.timeout(15_000),
      })
    } catch (error) {
      this.logger.error(
        `event=paystack_unreachable path=${logged} error=${error instanceof Error ? error.message : error}`,
      )
      throw new ServiceUnavailableException(
        "We couldn't reach the payment provider. Please try again in a moment.",
      )
    }
    const body = (await res.json().catch(() => null)) as {
      status?: boolean
      message?: string
      data?: T
    } | null
    if (!res.ok || !body?.status || body.data === undefined) {
      this.logger.error(
        `event=paystack_error path=${logged} http=${res.status} message=${body?.message ?? 'none'}`,
      )
      if (res.status >= 400 && res.status < 500 && res.status !== 429)
        throw new PaystackRejected(res.status, body?.message ?? 'No reason given')
      throw new ServiceUnavailableException(
        "The payment provider didn't accept the request. Please try again.",
      )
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
      requested_amount?: number
      currency: string
      channel?: string | null
      paid_at?: string | null
    }>(`/transaction/verify/${encodeURIComponent(reference)}`)
    return {
      reference: d.reference,
      status: d.status,
      amount: d.amount,
      requestedAmount: d.requested_amount ?? null,
      currency: d.currency,
      channel: d.channel ?? null,
      paidAt: d.paid_at ?? null,
    }
  }

  // ─── Transfers (paying learners what they earned) ─────────────────────────

  async banks(): Promise<{ code: string; name: string }[]> {
    const rows = await this.request<{ code: string; name: string; active?: boolean }[]>(
      '/bank?country=nigeria&currency=NGN&perPage=100&use_cursor=false',
    )
    const seen = new Set<string>()
    return rows
      .filter((b) => b.active !== false && !seen.has(b.code) && seen.add(b.code))
      .map(({ code, name }) => ({ code, name }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  /** The name the bank holds for an account number. */
  async accountName(bankCode: string, accountNumber: string) {
    const d = await this.request<{ account_name: string }>(
      `/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`,
    )
    return d.account_name
  }

  async createRecipient(input: { name: string; accountNumber: string; bankCode: string }) {
    const d = await this.request<{ recipient_code: string }>('/transferrecipient', {
      method: 'POST',
      body: JSON.stringify({
        type: 'nuban',
        name: input.name,
        account_number: input.accountNumber,
        bank_code: input.bankCode,
        currency: 'NGN',
      }),
    })
    return d.recipient_code
  }

  /** Sends money from the Paystack balance. Paystack refuses a reference it has already used. */
  async transfer(input: { amountKobo: number; recipientCode: string; reference: string; reason: string }) {
    return transferResult(
      await this.request<RawTransfer>('/transfer', {
        method: 'POST',
        body: JSON.stringify({
          source: 'balance',
          currency: 'NGN',
          amount: input.amountKobo,
          recipient: input.recipientCode,
          reference: input.reference,
          reason: input.reason,
        }),
      }),
    )
  }

  async verifyTransfer(reference: string) {
    return transferResult(
      await this.request<RawTransfer>(`/transfer/verify/${encodeURIComponent(reference)}`),
    )
  }

  /** Completes a transfer when the Paystack account asks for a one-time code. */
  async finalizeTransfer(transferCode: string, otp: string) {
    await this.request<unknown>('/transfer/finalize_transfer', {
      method: 'POST',
      body: JSON.stringify({ transfer_code: transferCode, otp }),
    })
  }

  async balanceKobo() {
    const rows = await this.request<{ currency: string; balance: number }[]>('/balance')
    return rows.find((b) => b.currency === 'NGN')?.balance ?? 0
  }

  /**
   * Checks that a webhook really came from Paystack. Two signing styles are accepted,
   * because Paystack's newer webhook endpoints come with their own whsec_ signing secret:
   *  - classic: x-paystack-signature = hex HMAC-SHA512 of the raw body
   *  - Standard Webhooks: webhook-id / webhook-timestamp / webhook-signature ("v1,<base64>"),
   *    HMAC-SHA256 of "id.timestamp.body", timestamp within 5 minutes
   * Keys tried: PAYSTACK_WEBHOOK_SECRET (as given, without its prefix, and base64-decoded)
   * and PAYSTACK_SECRET_KEY. Every candidate needs one of those secrets, so none is weaker.
   */
  verifyWebhook(
    rawBody: Buffer | undefined,
    headers: Record<string, string | string[] | undefined>,
  ) {
    if (!rawBody) return false
    const header = (name: string) => {
      const value = headers[name]
      return Array.isArray(value) ? value[0] : value
    }
    // Current Paystack contract: whole whsec_ secret, timestamp.rawBody, hex SHA512.
    const modern = header('paystack-signature')
    if (modern) {
      const parts = modern.split(',').map((p) => p.trim())
      const times = parts.filter((p) => p.startsWith('t=')).map((p) => p.slice(2))
      const secret = this.config.get<string>('PAYSTACK_WEBHOOK_SECRET', '').trim()
      if (
        secret &&
        times.length === 1 &&
        /^\d+$/.test(times[0]!) &&
        Math.abs(Date.now() / 1000 - Number(times[0])) <= 300
      ) {
        const expected = createHmac('sha512', secret)
          .update(times[0]! + '.')
          .update(rawBody)
          .digest()
        if (
          parts
            .filter((p) => p.startsWith('v1='))
            .some((p) => {
              const sig = p.slice(p.indexOf(':') + 1)
              return (
                /^v1=whk_[^:]+:/.test(p) &&
                /^[0-9a-f]{128}$/.test(sig) &&
                safeEqual(expected, Buffer.from(sig, 'hex'))
              )
            })
        )
          return true
      }
      return false
    }
    const keys = this.webhookKeys()
    if (!keys.length) return false

    const classic = header('x-paystack-signature')
    if (classic && /^[0-9a-f]{128}$/i.test(classic)) {
      const given = Buffer.from(classic, 'hex')
      for (const [label, key] of keys) {
        if (safeEqual(createHmac('sha512', key).update(rawBody).digest(), given)) {
          this.logger.log(`event=paystack_webhook_verified scheme=classic key=${label}`)
          return true
        }
      }
    }

    const id = header('webhook-id')
    const timestamp = header('webhook-timestamp')
    const signatures = header('webhook-signature')
    if (id && timestamp && signatures && /^\d{1,12}$/.test(timestamp)) {
      if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) {
        this.logger.warn('event=paystack_webhook_rejected reason=stale_timestamp')
        return false
      }
      const given = signatures
        .split(' ')
        .map((s) => s.split(','))
        .filter(([version, sig]) => version === 'v1' && sig)
        .map(([, sig]) => Buffer.from(sig!, 'base64'))
      const signed = Buffer.concat([Buffer.from(`${id}.${timestamp}.`), rawBody])
      for (const [label, key] of keys) {
        const expected = createHmac('sha256', key).update(signed).digest()
        if (given.some((g) => safeEqual(expected, g))) {
          this.logger.log(`event=paystack_webhook_verified scheme=standard key=${label}`)
          return true
        }
      }
    }

    const present = [
      'x-paystack-signature',
      'webhook-id',
      'webhook-timestamp',
      'webhook-signature',
    ].filter((h) => header(h))
    this.logger.warn(
      `event=paystack_webhook_rejected reason=signature headers=${present.join('|') || 'none'}`,
    )
    return false
  }

  private webhookKeys(): [string, Buffer][] {
    const keys: [string, Buffer][] = []
    const webhook = this.config.get<string>('PAYSTACK_WEBHOOK_SECRET', '').trim()
    if (webhook) {
      keys.push(['webhook_full', Buffer.from(webhook)])
      const bare = webhook.replace(/^whsec_/, '')
      if (bare !== webhook) {
        keys.push(['webhook_bare', Buffer.from(bare)])
        const decoded = Buffer.from(bare, 'base64')
        if (decoded.length >= 16) keys.push(['webhook_base64', decoded])
      }
    }
    if (this.secret) keys.push(['secret_key', Buffer.from(this.secret)])
    return keys
  }
}

interface RawTransfer {
  status: string
  amount: number
  transfer_code?: string | null
}
const transferResult = (d: RawTransfer): PaystackTransfer => ({
  status: d.status,
  amount: d.amount,
  transferCode: d.transfer_code ?? null,
})

function safeEqual(a: Buffer, b: Buffer) {
  return a.length === b.length && timingSafeEqual(a, b)
}
