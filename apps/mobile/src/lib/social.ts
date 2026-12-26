import { Platform } from 'react-native'
import { isRunningInExpoGo } from 'expo'
import * as Apple from 'expo-apple-authentication'
import { GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from './config'

export type SocialProvider = 'GOOGLE' | 'APPLE'
/** What the server needs to know who this is. It checks everything here with Google or Apple. */
export interface SocialProof {
  provider: SocialProvider
  idToken: string
  authorizationCode?: string
  name?: string
}

/** Google's code exists only in real builds, and each phone needs its own client ID. */
export const canUse: Record<SocialProvider, boolean> = {
  GOOGLE:
    !isRunningInExpoGo() &&
    !!GOOGLE_WEB_CLIENT_ID &&
    (Platform.OS === 'android' || !!GOOGLE_IOS_CLIENT_ID),
  APPLE: Platform.OS === 'ios',
}

/** Resolves to null when the student changes their mind. */
export const askWho = (provider: SocialProvider): Promise<SocialProof | null> =>
  provider === 'GOOGLE' ? askGoogle() : askApple()

async function askGoogle(): Promise<SocialProof | null> {
  // Loaded only when used: just importing it crashes where the native part is missing
  const google =
    require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin')
  google.GoogleSignin.configure({
    webClientId: GOOGLE_WEB_CLIENT_ID,
    iosClientId: GOOGLE_IOS_CLIENT_ID || undefined,
  })
  try {
    await google.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true })
    const reply = await google.GoogleSignin.signIn()
    if (!google.isSuccessResponse(reply)) return null
    const { idToken } = reply.data
    // Forget the choice, so signing in again offers every Google account on the phone
    void google.GoogleSignin.signOut().catch(() => undefined)
    if (!idToken) throw new Error('no token')
    return { provider: 'GOOGLE', idToken }
  } catch (error) {
    const code = google.isErrorWithCode(error) ? error.code : ''
    if (code === google.statusCodes.IN_PROGRESS) return null
    throw new Error(
      code === google.statusCodes.PLAY_SERVICES_NOT_AVAILABLE
        ? 'This device needs Google Play services for that. You can use your email instead.'
        : 'Google sign-in didn’t finish. Try again, or use your email.',
    )
  }
}

async function askApple(): Promise<SocialProof | null> {
  try {
    const reply = await Apple.signInAsync({
      requestedScopes: [
        Apple.AppleAuthenticationScope.FULL_NAME,
        Apple.AppleAuthenticationScope.EMAIL,
      ],
    })
    if (!reply.identityToken) throw new Error('no token')
    // Apple gives the name only the very first time
    const name = [reply.fullName?.givenName, reply.fullName?.familyName].filter(Boolean).join(' ')
    return {
      provider: 'APPLE',
      idToken: reply.identityToken,
      ...(reply.authorizationCode && { authorizationCode: reply.authorizationCode }),
      ...(name && { name }),
    }
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_REQUEST_CANCELED') return null
    throw new Error('Apple sign-in didn’t finish. Try again, or use your email.')
  }
}
