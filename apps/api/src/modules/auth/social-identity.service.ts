import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPublicKey,
  randomBytes,
  type JsonWebKey,
} from 'node:crypto'
import type { SocialProvider } from './dto/social-sign-in.dto'

const PROVIDERS = {
  GOOGLE: {
    name: 'Google',
    keys: 'https://www.googleapis.com/oauth2/v3/certs',
    issuers: ['https://accounts.google.com', 'accounts.google.com'],
    clients: 'GOOGLE_CLIENT_IDS',
  },
  APPLE: {
    name: 'Apple',
    keys: 'https://appleid.apple.com/auth/keys',
    issuers: ['https://appleid.apple.com'],
    clients: 'APPLE_CLIENT_IDS',
  },
} as const
const APPLE = 'https://appleid.apple.com'
const TIMEOUT_MS = 8000
const KEYS_TTL_MS = 60 * 60_000
// Tokens last an hour, but a sign-in is used at once. A short window limits a leaked one.
const MAX_AGE_SECONDS = 10 * 60

type Jwk = JsonWebKey & { kid?: string }
interface Claims {
  sub?: string
  aud?: string
  email?: string
  /** Apple has sent this as text. */
  email_verified?: boolean | string
  /** Google Workspace domain: Google runs the mailbox, as it does for gmail.com. */
  hd?: string
  name?: string
}
export interface SocialPerson {
  provider: SocialProvider
  subject: string
  /** The app or website the token was made for. */
  client: string
  email: string | null
  /** True only when the provider controls or has just checked the mailbox. */
  emailProven: boolean
  name: string | null
}

/** Talks to Google and Apple. Nothing here knows about NightKlass accounts. */
@Injectable()
export class SocialIdentityService {
  private readonly logger = new Logger(SocialIdentityService.name)
  private readonly cache = new Map<SocialProvider, { keys: Jwk[]; at: number }>()
  constructor(
    private readonly config: ConfigService,
    private readonly jwt: JwtService,
  ) {}

  private list(name: string) {
    return (this.config.get<string>(name) ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
  }

  async verify(provider: SocialProvider, idToken: string): Promise<SocialPerson> {
    const { name, issuers, clients } = PROVIDERS[provider]
    const audience = this.list(clients)
    if (!audience.length) throw new ServiceUnavailableException(`${name} sign-in is not available yet.`)
    const refused = () =>
      new UnauthorizedException(`${name} could not confirm that sign-in. Please try again.`)

    const kid = this.jwt.decode<{ header?: { kid?: string } } | null>(idToken, { complete: true })
      ?.header?.kid
    if (!kid) throw refused()
    const key = await this.key(provider, kid)
    if (!key) throw refused()
    let claims: Claims
    try {
      claims = await this.jwt.verifyAsync<Claims>(idToken, {
        secret: createPublicKey({ key, format: 'jwk' }).export({ type: 'spki', format: 'pem' }),
        algorithms: ['RS256'],
        audience: audience as [string, ...string[]],
        issuer: [...issuers] as [string, ...string[]],
        maxAge: MAX_AGE_SECONDS,
        clockTolerance: 30,
      })
    } catch {
      throw refused()
    }
    if (!claims.sub || typeof claims.aud !== 'string') throw refused()

    const email = claims.email?.trim().toLowerCase() || null
    const verified = claims.email_verified === true || claims.email_verified === 'true'
    return {
      provider,
      subject: claims.sub,
      client: claims.aud,
      email,
      // Google can hold a stale check for addresses hosted elsewhere, and says not to rely on it
      emailProven:
        !!email &&
        verified &&
        (provider === 'APPLE' || !!claims.hd || email.endsWith('@gmail.com')),
      name: claims.name?.trim() || null,
    }
  }

  private async key(provider: SocialProvider, kid: string) {
    const saved = this.cache.get(provider)
    const known = saved?.keys.find((k) => k.kid === kid)
    if (known && Date.now() - saved!.at < KEYS_TTL_MS) return known
    // An unknown key may be new, but made-up ones must not turn into endless requests
    if (saved && !known && Date.now() - saved.at < 30_000) return undefined
    try {
      const keys = await this.fetchKeys(provider)
      this.cache.set(provider, { keys, at: Date.now() })
      return keys.find((k) => k.kid === kid)
    } catch (err) {
      if (known) return known
      this.logger.error(`event=social_keys_failed provider=${provider} reason=${reason(err)}`)
      throw new ServiceUnavailableException(
        `We could not reach ${PROVIDERS[provider].name}. Try again, or use your email.`,
      )
    }
  }

  /** Separate so tests can supply their own keys. */
  async fetchKeys(provider: SocialProvider): Promise<Jwk[]> {
    const res = await fetch(PROVIDERS[provider].keys, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return ((await res.json()) as { keys: Jwk[] }).keys
  }

  // ─── Disconnecting Sign in with Apple ─────────────────────────────────────

  /** Swaps the one-time code for a token that can end the link later. Best effort. */
  async appleRevokeToken(client: string, code: string): Promise<string | null> {
    if (!this.appleKeySet()) return null
    try {
      // The app is listed first; any other client is the website, whose codes carry a return address
      const redirect =
        client === this.list('APPLE_CLIENT_IDS')[0]
          ? undefined
          : this.config.get<string>('APPLE_WEB_REDIRECT_URI')
      const res = await this.appleRequest('/auth/token', client, {
        grant_type: 'authorization_code',
        code,
        ...(redirect ? { redirect_uri: redirect } : {}),
      })
      const { refresh_token: token } = (await res.json()) as { refresh_token?: string }
      return token ? this.seal(token) : null
    } catch (err) {
      this.logger.warn(`event=apple_code_exchange_failed reason=${reason(err)}`)
      return null
    }
  }

  async appleDisconnect(client: string, sealed: string) {
    try {
      await this.appleRequest('/auth/revoke', client, {
        token: this.open(sealed),
        token_type_hint: 'refresh_token',
      })
    } catch (err) {
      this.logger.error(`event=apple_revoke_failed reason=${reason(err)}`)
    }
  }

  private appleKeySet() {
    return ['APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY'].every((k) =>
      this.config.get<string>(k),
    )
  }

  /** Separate so tests never contact Apple. */
  async appleRequest(path: string, client: string, body: Record<string, string>) {
    const secret = this.jwt.sign(
      {},
      {
        algorithm: 'ES256',
        // Hosting panels often keep a pasted key on one line
        secret: this.config.getOrThrow<string>('APPLE_PRIVATE_KEY').replace(/\\n/g, '\n'),
        keyid: this.config.getOrThrow<string>('APPLE_KEY_ID'),
        issuer: this.config.getOrThrow<string>('APPLE_TEAM_ID'),
        audience: APPLE,
        subject: client,
        expiresIn: '5m',
      },
    )
    const res = await fetch(APPLE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: client, client_secret: secret, ...body }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res
  }

  private sealKey() {
    return createHash('sha256')
      .update(`apple-revoke:${this.config.getOrThrow<string>('JWT_REFRESH_SECRET')}`)
      .digest()
  }
  private seal(text: string) {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', this.sealKey(), iv)
    const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
  }
  private open(sealed: string) {
    const raw = Buffer.from(sealed, 'base64')
    const decipher = createDecipheriv('aes-256-gcm', this.sealKey(), raw.subarray(0, 12))
    decipher.setAuthTag(raw.subarray(12, 28))
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
  }
}

const reason = (err: unknown) => (err instanceof Error ? err.message : 'unknown')
