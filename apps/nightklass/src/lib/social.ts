/**
 * Google and Apple's own sign-in scripts. Each is loaded only when its button is shown, and only when
 * its client ID is set, so leaving an ID blank turns that button off.
 */
export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? ''
export const APPLE_CLIENT_ID = process.env.NEXT_PUBLIC_APPLE_CLIENT_ID ?? ''
export const hasSocial = !!(GOOGLE_CLIENT_ID || APPLE_CLIENT_ID)

/** What the server needs to know who this is. It checks everything here with Google or Apple. */
export interface SocialProof {
  provider: 'GOOGLE' | 'APPLE'
  idToken: string
  authorizationCode?: string
  name?: string
}

interface GoogleId {
  initialize(options: {
    client_id: string
    callback: (reply: { credential: string }) => void
    use_fedcm_for_button?: boolean
  }): void
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void
}
interface AppleReply {
  authorization: { id_token: string; code?: string }
  user?: { name?: { firstName?: string; lastName?: string } }
}
interface AppleId {
  init(options: Record<string, string | boolean>): void
  signIn(): Promise<AppleReply>
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } }
    AppleID?: { auth: AppleId }
  }
}

const loading = new Map<string, Promise<void>>()
function script(src: string) {
  let ready = loading.get(src)
  if (!ready) {
    ready = new Promise<void>((resolve, reject) => {
      const tag = document.createElement('script')
      tag.src = src
      tag.async = true
      tag.onload = () => resolve()
      tag.onerror = () => {
        // Let a later visit try again, for example once the internet is back
        loading.delete(src)
        tag.remove()
        reject(new Error('script'))
      }
      document.head.append(tag)
    })
    loading.set(src, ready)
  }
  return ready
}

/** Google draws its own button, which its rules require. */
export async function drawGoogleButton(parent: HTMLElement, done: (proof: SocialProof) => void) {
  await script('https://accounts.google.com/gsi/client')
  const id = window.google!.accounts.id
  id.initialize({
    client_id: GOOGLE_CLIENT_ID,
    callback: ({ credential }) => done({ provider: 'GOOGLE', idToken: credential }),
  })
  parent.replaceChildren()
  id.renderButton(parent, {
    theme: 'outline',
    size: 'large',
    text: 'continue_with',
    shape: 'pill',
    logo_alignment: 'center',
    width: Math.min(400, Math.max(200, parent.clientWidth)),
  })
}

/** Fetched ahead of the tap, or the browser would block Apple's window as a pop-up. */
export async function prepareApple() {
  await script(
    'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js',
  )
  window.AppleID!.auth.init({
    clientId: APPLE_CLIENT_ID,
    scope: 'name email',
    // Must match a Return URL on the Services ID, and APPLE_WEB_REDIRECT_URI on the server
    redirectURI: `${location.origin}/login`,
    usePopup: true,
  })
}

/** Null when the person closed Apple's window. */
export async function askApple(): Promise<SocialProof | null> {
  try {
    const { authorization, user } = await window.AppleID!.auth.signIn()
    const name = [user?.name?.firstName, user?.name?.lastName].filter(Boolean).join(' ')
    return {
      provider: 'APPLE',
      idToken: authorization.id_token,
      ...(authorization.code ? { authorizationCode: authorization.code } : {}),
      ...(name ? { name } : {}),
    }
  } catch (err) {
    const code = (err as { error?: string } | null)?.error
    if (code === 'popup_closed_by_user' || code === 'user_cancelled_authorize') return null
    throw new Error('Apple sign-in did not finish. Please try again.')
  }
}
