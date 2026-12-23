import type { NextConfig } from 'next'

const apiOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1').origin
  } catch {
    return ''
  }
})()
const dev = process.env.NODE_ENV !== 'production'
const storageOrigins = 'https://*.r2.cloudflarestorage.com'

// Next.js App Router injects inline bootstrap scripts, so script-src needs
// 'unsafe-inline' unless every page becomes dynamic for nonces. The policy
// still blocks other third-party scripts, plugins, framing and — most importantly
// for stolen-session risk — connections to any origin other than the API.
// Google and Apple's sign-in scripts, allowed only once each one is switched on.
const google = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID
const googleSource = google ? ' https://accounts.google.com/gsi/' : ''
const scripts =
  (google ? ' https://accounts.google.com/gsi/client' : '') +
  (process.env.NEXT_PUBLIC_APPLE_CLIENT_ID ? ' https://appleid.cdn-apple.com' : '')
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}${scripts}`,
  `style-src 'self' 'unsafe-inline'${google ? ' https://accounts.google.com/gsi/style' : ''}`,
  // YouTube thumbnails for recommended videos; data: for inline icons. Lesson pictures
  // and read-aloud audio are short-lived signed links from the API or R2 storage.
  `img-src 'self' data: blob: https://i.ytimg.com ${apiOrigin} ${storageOrigins}`,
  `media-src 'self' blob: ${apiOrigin} ${storageOrigins}`,
  "font-src 'self' data:",
  `connect-src 'self' ${apiOrigin}${googleSource}${dev ? ' ws: http://localhost:* http://127.0.0.1:*' : ''}`,
  // Downloads open short-lived signed storage links in a new tab.
  `frame-src ${googleSource || "'none'"}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

const nextConfig: NextConfig = {
  transpilePackages: ['@assessiq/types'],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: contentSecurityPolicy },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          ...(dev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]),
        ],
      },
    ]
  },
}

export default nextConfig
