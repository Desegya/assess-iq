import { describe, expect, it } from 'vitest'
import { createHmac } from 'crypto'
import { PaystackClient } from './paystack.client'

const WEBHOOK = 'whsec_' + Buffer.from('0123456789abcdef0123456789abcdef').toString('base64')
const SECRET = 'sk_test_secret'
const client = (env: Record<string, string>) =>
  new PaystackClient({ get: (k: string, d = '') => env[k] ?? d } as never)
const body = Buffer.from(JSON.stringify({ event: 'charge.success', data: { reference: 'nk_1' } }))

function standard(key: Buffer, at = Math.floor(Date.now() / 1000)) {
  const sig = createHmac('sha256', key).update(`msg_1.${at}.${body}`).digest('base64')
  return {
    'webhook-id': 'msg_1',
    'webhook-timestamp': String(at),
    'webhook-signature': `v1,${sig}`,
  }
}

describe('PaystackClient.verifyWebhook', () => {
  const both = client({ PAYSTACK_SECRET_KEY: SECRET, PAYSTACK_WEBHOOK_SECRET: WEBHOOK })

  it('accepts the classic signature made with the secret key or the webhook secret', () => {
    for (const key of [SECRET, WEBHOOK]) {
      const sig = createHmac('sha512', key).update(body).digest('hex')
      expect(both.verifyWebhook(body, { 'x-paystack-signature': sig })).toBe(true)
    }
  })

  it('accepts Standard Webhooks signatures made with the decoded or plain webhook secret', () => {
    const bare = WEBHOOK.slice('whsec_'.length)
    expect(both.verifyWebhook(body, standard(Buffer.from(bare, 'base64')))).toBe(true)
    expect(both.verifyWebhook(body, standard(Buffer.from(bare)))).toBe(true)
  })

  it('accepts the documented timestamped Paystack header and rejects stale deliveries', () => {
    const at = Math.floor(Date.now() / 1000)
    const sig = createHmac('sha512', WEBHOOK).update(`${at}.`).update(body).digest('hex')
    expect(both.verifyWebhook(body, { 'paystack-signature': `t=${at},v1=whk_test:${sig}` })).toBe(
      true,
    )
    expect(
      both.verifyWebhook(body, { 'paystack-signature': `t=${at - 600},v1=whk_test:${sig}` }),
    ).toBe(false)
  })

  it('rejects forged, stale, tampered or unsigned webhooks', () => {
    const forged = createHmac('sha512', 'not-the-key').update(body).digest('hex')
    expect(both.verifyWebhook(body, { 'x-paystack-signature': forged })).toBe(false)
    const decoded = Buffer.from(WEBHOOK.slice(6), 'base64')
    expect(both.verifyWebhook(body, standard(decoded, Math.floor(Date.now() / 1000) - 600))).toBe(
      false,
    )
    expect(
      both.verifyWebhook(
        Buffer.from('{"event":"charge.success","data":{"amount":1}}'),
        standard(decoded),
      ),
    ).toBe(false)
    expect(both.verifyWebhook(body, {})).toBe(false)
    expect(
      client({}).verifyWebhook(body, {
        'x-paystack-signature': createHmac('sha512', '').update(body).digest('hex'),
      }),
    ).toBe(false)
  })
})
