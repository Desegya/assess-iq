import { useState } from 'react'
import { ActivityIndicator, Image, Pressable, View } from 'react-native'
import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from 'expo-apple-authentication'
import { messageOf } from '@/lib/api'
import { askWho, canUse, type SocialProof, type SocialProvider } from '@/lib/social'
import { useColors } from '@/lib/theme'
import { Icon, Notice, T } from './ui'

/** The Google and Apple buttons, in the look each company requires. */
export function SocialButtons({
  onProof,
  only = ['GOOGLE', 'APPLE'],
  compact,
}: {
  /** Anything it throws is shown under the buttons. */
  onProof: (proof: SocialProof) => Promise<void>
  only?: SocialProvider[]
  /** Just the two logos, side by side. */
  compact?: boolean
}) {
  const c = useColors()
  const [busy, setBusy] = useState<SocialProvider | null>(null)
  const [error, setError] = useState('')
  const shown = only.filter((provider) => canUse[provider])

  async function ask(provider: SocialProvider) {
    if (busy) return
    setBusy(provider)
    setError('')
    try {
      const proof = await askWho(provider)
      if (proof) await onProof(proof)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(null)
    }
  }
  if (!shown.length) return null
  if (compact)
    return (
      <View style={{ gap: 10 }}>
        <View
          style={{ flexDirection: 'row', gap: 12, opacity: busy ? 0.6 : 1 }}
          pointerEvents={busy ? 'none' : 'auto'}
        >
          {shown.map((provider) => {
            const google = provider === 'GOOGLE'
            const ink = google ? '#1f1f1f' : c.dark ? '#000' : '#fff'
            return (
              <Pressable
                key={provider}
                accessibilityRole="button"
                accessibilityLabel={`Continue with ${google ? 'Google' : 'Apple'}`}
                accessibilityState={{ busy: busy === provider }}
                onPress={() => void ask(provider)}
                style={({ pressed }) => ({
                  flex: 1,
                  height: 50,
                  borderRadius: 14,
                  borderWidth: google ? 1 : 0,
                  borderColor: '#747775',
                  backgroundColor: google || c.dark ? '#fff' : '#000',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                {busy === provider ? (
                  <ActivityIndicator color={ink} />
                ) : google ? (
                  <Image
                    source={require('@/assets/brand/google.png')}
                    style={{ width: 22, height: 22 }}
                    accessibilityIgnoresInvertColors
                  />
                ) : (
                  <Icon name="logo-apple" size={24} color={ink} />
                )}
              </Pressable>
            )
          })}
        </View>
        {!!error && <Notice>{error}</Notice>}
      </View>
    )
  return (
    <View style={{ gap: 10, opacity: busy ? 0.6 : 1 }} pointerEvents={busy ? 'none' : 'auto'}>
      {shown.includes('GOOGLE') && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: busy === 'GOOGLE' }}
          onPress={() => void ask('GOOGLE')}
          style={{
            minHeight: 50,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: '#747775',
            backgroundColor: '#fff',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
          }}
        >
          {busy === 'GOOGLE' ? (
            <ActivityIndicator color="#1f1f1f" />
          ) : (
            <Image
              source={require('@/assets/brand/google.png')}
              style={{ width: 20, height: 20 }}
              accessibilityIgnoresInvertColors
            />
          )}
          <T kind="strong" style={{ color: '#1f1f1f' }}>
            Continue with Google
          </T>
        </Pressable>
      )}
      {shown.includes('APPLE') && (
        <AppleAuthenticationButton
          key={c.dark ? 'dark' : 'light'} // Its colour is fixed once drawn
          buttonType={AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={
            c.dark ? AppleAuthenticationButtonStyle.WHITE : AppleAuthenticationButtonStyle.BLACK
          }
          cornerRadius={14}
          style={{ height: 50 }}
          onPress={() => void ask('APPLE')}
        />
      )}
      {!!error && <Notice>{error}</Notice>}
    </View>
  )
}
