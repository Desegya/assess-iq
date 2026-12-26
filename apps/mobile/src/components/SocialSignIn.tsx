import { View } from 'react-native'
import { router } from 'expo-router'
import { useAuth } from '@/lib/auth'
import { ApiError } from '@/lib/session'
import { canUse, type SocialProof } from '@/lib/social'
import { useColors } from '@/lib/theme'
import { SocialButtons } from './SocialButtons'
import { T } from './ui'

export interface Unfinished {
  proof: SocialProof
  what: 'NEW_ACCOUNT' | 'PASSWORD_REQUIRED'
  email: string
}
/** Kept in memory only: it holds a sign-in token, which must not end up in a link. */
let unfinished: Unfinished | null = null
export const takeUnfinished = () => unfinished

/** Google and Apple: full buttons above an email form, or `compact` logos below other choices. */
export function SocialSignIn({ compact }: { compact?: boolean }) {
  const { signInSocial } = useAuth()
  const c = useColors()
  if (!canUse.GOOGLE && !canUse.APPLE) return null
  async function begin(proof: SocialProof) {
    try {
      await signInSocial(proof)
    } catch (error) {
      const code = error instanceof ApiError ? error.code : undefined
      if (code !== 'NEW_ACCOUNT' && code !== 'PASSWORD_REQUIRED') throw error
      unfinished = { proof, what: code, email: (error as ApiError).email ?? '' }
      router.push('/finish-sign-in')
    }
  }
  const line = { flex: 1, height: 1, backgroundColor: c.line }
  const divider = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={line} />
      <T kind="small" tone="muted">
        {compact ? 'or continue with' : 'or use your email'}
      </T>
      <View style={line} />
    </View>
  )
  return (
    <View style={{ gap: 16 }}>
      {compact && divider}
      <SocialButtons onProof={begin} compact={compact} />
      {!compact && divider}
    </View>
  )
}
