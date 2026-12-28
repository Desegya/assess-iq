import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Resend } from 'resend'
import { EmailBrand, renderEmail } from './email-templates'

/** Which product the person is using; decides the sender, links and branding. */
export type ProductApp = 'nightklass' | 'kwikeval'
export const PRODUCT_APPS: ProductApp[] = ['nightklass', 'kwikeval']

export interface OutgoingEmail {
  to: string
  subject: string
  text: string
  html?: string
  app?: ProductApp
  headers?: Record<string, string>
}

/**
 * Transactional email through Resend. Without RESEND_API_KEY and a sender address the
 * service refuses to send (callers log the failure); it never pretends delivery succeeded.
 * Senders: EMAIL_FROM (Nightklass, and the fallback) and KWIKEVAL_EMAIL_FROM (KwikEval).
 * Tests replace `deliver` to capture messages.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name)
  private readonly client: Resend | null
  constructor(private readonly config: ConfigService) {
    const key = config.get<string>('RESEND_API_KEY')
    this.client = key ? new Resend(key) : null
  }

  private sender(app: ProductApp = 'nightklass') {
    const fallback = this.config.get<string>('EMAIL_FROM')
    return app === 'kwikeval' ? this.config.get<string>('KWIKEVAL_EMAIL_FROM') || fallback : fallback
  }

  private kwikevalUrl() {
    return (
      this.config.get<string>('KWIKEVAL_URL') ??
      (process.env.NODE_ENV === 'production' ? 'https://www.kwikeval.com' : 'http://localhost:3000')
    )
  }

  brand(app: ProductApp): EmailBrand {
    if (app === 'kwikeval') {
      return { name: 'KwikEval', siteUrl: this.kwikevalUrl(), tagline: 'Quick, fair tests for your class' }
    }
    const reset = new URL(this.config.get<string>('PASSWORD_RESET_URL', 'http://localhost:3002/reset-password'))
    return { name: 'NightKlass', siteUrl: reset.origin, tagline: 'Your personal study coach' }
  }

  private link(app: ProductApp, path: 'reset-password' | 'verify-email', token: string) {
    const url =
      app === 'kwikeval'
        ? new URL(path, this.kwikevalUrl())
        : (() => {
            const u = new URL(this.config.get<string>('PASSWORD_RESET_URL', 'http://localhost:3002/reset-password'))
            u.pathname = u.pathname.replace(/[^/]*$/, path)
            return u
          })()
    // Tokens travel in the URL fragment so they are not sent to servers or written to access logs.
    url.hash = `token=${encodeURIComponent(token)}`
    return url.toString()
  }

  async deliver(message: OutgoingEmail) {
    const from = this.sender(message.app)
    if ((!this.client || !from) && process.env.NODE_ENV !== 'production') {
      // Local development without an email provider: print the message so links can be followed.
      this.logger.warn(`[dev email] to=${message.to} subject="${message.subject}"\n${message.text}`)
      return
    }
    if (!this.client || !from) throw new ServiceUnavailableException('Email delivery is not configured')
    const { error } = await this.client.emails.send({
      from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      ...(message.html ? { html: message.html } : {}),
      ...(message.headers ? { headers: message.headers } : {}),
    })
    if (error) throw new Error(`Email provider rejected the message: ${error.name}`)
  }

  sendPasswordReset(to: string, name: string, token: string, app: ProductApp = 'nightklass') {
    const brand = this.brand(app)
    const { html, text } = renderEmail(brand, {
      preview: 'Here is your link to choose a new one. It works for 30 minutes.',
      heading: 'Let’s get you back in',
      greeting: `Hi ${firstName(name)},`,
      paragraphs: [
        `Forgot your ${brand.name} password? It happens to all of us. Tap the button and pick a new one.`,
      ],
      button: { label: 'Choose a new password', url: this.link(app, 'reset-password', token) },
      showLink: true,
      note: 'The link works once, for the next 30 minutes. To keep you safe, we’ll sign you out on your other devices.',
      footer: 'Didn’t ask for this? No worries. Ignore this email and your password stays the same.',
    })
    return this.deliver({ to, app, subject: `Reset your ${brand.name} password`, text, html })
  }

  sendEmailVerification(to: string, name: string, token: string, app: ProductApp = 'nightklass') {
    const brand = this.brand(app)
    const { html, text } = renderEmail(brand, {
      preview: 'One quick tap and you’re all set.',
      heading: `Welcome to ${brand.name}`,
      greeting: `Hi ${firstName(name)},`,
      paragraphs:
        app === 'kwikeval'
          ? [
              'We’re glad you’re here. One quick thing: tap the button so we know this email is really yours.',
              'It’s worth doing now, because most lecturers only let in students with a confirmed school email.',
            ]
          : [
              'We’re glad you’re here. One quick thing: tap the button so we know this email is really yours.',
              'That way, if you ever forget your password, we can help you back in.',
            ],
      button: { label: 'Yes, this is my email', url: this.link(app, 'verify-email', token) },
      showLink: true,
      note: 'The link works for 48 hours. If it runs out, you can ask for a new one after you sign in.',
      footer: `Didn’t sign up for ${brand.name}? Someone may have typed your address by mistake. You can ignore this email.`,
    })
    return this.deliver({ to, app, subject: `Confirm your ${brand.name} email`, text, html })
  }
}

/** "ADA OBI" and "ada obi" both greet as "Ada". */
export function firstName(name: string) {
  const first = name.trim().split(/\s+/)[0] ?? ''
  if (!first) return 'there'
  return first === first.toUpperCase() || first === first.toLowerCase()
    ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase()
    : first
}
