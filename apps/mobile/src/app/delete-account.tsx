import { useState } from 'react'
import { View } from 'react-native'
import { router } from 'expo-router'
import { SocialButtons } from '@/components/SocialButtons'
import { Button, Field, Loading, Notice, Screen, T } from '@/components/ui'
import { api, messageOf, publicPost } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { canUse, type SocialProvider } from '@/lib/social'
import { useLoad } from '@/lib/use-load'

export default function DeleteAccount() {
  const { user, signOut } = useAuth()
  const me = useLoad<{ hasPassword: boolean; signInWith: SocialProvider[] }>('/auth/me')
  const noPassword = me.data?.hasPassword === false
  const providers = me.data?.signInWith?.filter((p) => canUse[p]) ?? []
  const [mailed, setMailed] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function linkByEmail() {
    setBusy(true)
    setError('')
    try {
      await publicPost('/auth/forgot-password', { email: user!.email })
      setMailed(true)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }
  async function remove(proof: { password: string } | { social: object }) {
    setBusy(true)
    setError('')
    try {
      await api.del('/users/me', { ...proof, confirmation: 'DELETE MY ACCOUNT' })
      await signOut()
    } catch (err) {
      setError(messageOf(err))
      setBusy(false)
    }
  }

  return (
    <Screen>
      <View style={{ gap: 6, marginBottom: 8 }}>
        <T kind="display">Delete your account?</T>
        <T tone="muted">
          This removes your courses, lessons, quizzes and progress for good, on your device and on
          the web. It can’t be undone.
        </T>
      </View>
      {me.error && !me.data ? (
        <Notice retry={() => void me.reload()}>{me.error}</Notice>
      ) : !me.data ? (
        <Loading rows={1} />
      ) : noPassword ? (
        providers.length ? (
          <>
            <T kind="small">
              Sign in once more to prove it’s you. Your account is deleted as soon as you do.
            </T>
            <SocialButtons
              only={providers}
              onProof={({ provider, idToken }) => remove({ social: { provider, idToken } })}
            />
          </>
        ) : mailed ? (
          <Notice tone="good">
            We’ve emailed you a link to set a password. Set it, sign in with it, then come back
            here.
          </Notice>
        ) : (
          <>
            <T kind="small">
              You sign in with an account this device can’t check. Set a password first, so we know
              it’s you.
            </T>
            <Button
              label="Email me a link"
              kind="secondary"
              busy={busy}
              onPress={() => void linkByEmail()}
            />
          </>
        )
      ) : (
        <Field
          label="Your password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
        />
      )}
      {!!error && <Notice>{error}</Notice>}
      <View style={{ gap: 8 }}>
        {me.data && !noPassword && (
          <Button
            label="Delete my account"
            kind="danger"
            disabled={!password}
            busy={busy}
            onPress={() => void remove({ password })}
          />
        )}
        <Button
          label="Keep my account"
          kind="quiet"
          disabled={busy}
          onPress={() => router.back()}
        />
      </View>
    </Screen>
  )
}
