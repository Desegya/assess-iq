import { useState } from 'react'
import { Redirect, router } from 'expo-router'
import { Agreement } from '@/components/Agreement'
import { takeUnfinished } from '@/components/SocialSignIn'
import { Button, Field, Notice, Screen, T } from '@/components/ui'
import { messageOf } from '@/lib/api'
import { useAuth } from '@/lib/auth'

/** The one extra step after Google or Apple: agree to a new account, or prove an old one. */
export default function FinishSignIn() {
  const { signInSocial } = useAuth()
  const [ask] = useState(takeUnfinished)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!ask) return <Redirect href="/welcome" />
  const isNew = ask.what === 'NEW_ACCOUNT'

  async function finish() {
    setBusy(true)
    setError('')
    try {
      await signInSocial(ask!.proof, isNew ? { agreed: true } : { password })
    } catch (err) {
      setError(messageOf(err))
      setBusy(false)
    }
  }
  return (
    <Screen>
      <T kind="display">{isNew ? 'Welcome to NightKlass.' : 'You already have an account.'}</T>
      <T tone="muted">
        {isNew
          ? `We’ll make a free account for ${ask.email}. It works on the website too.`
          : `Enter the NightKlass password for ${ask.email} once. After this, ${ask.proof.provider === 'APPLE' ? 'Apple' : 'Google'} is enough.`}
      </T>
      {!!error && <Notice>{error}</Notice>}
      {!isNew && (
        <Field
          label="NightKlass password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          textContentType="password"
          autoComplete="current-password"
          returnKeyType="go"
          onSubmitEditing={() => password && void finish()}
        />
      )}
      <Button
        label={isNew ? 'Create my account' : 'Connect and sign in'}
        busy={busy}
        disabled={!isNew && !password}
        onPress={() => void finish()}
      />
      {isNew ? (
        <Agreement />
      ) : (
        <Button
          label="I don’t remember it"
          kind="quiet"
          onPress={() => router.push('/forgot-password')}
        />
      )}
    </Screen>
  )
}
