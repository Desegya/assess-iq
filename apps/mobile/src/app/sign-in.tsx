import { useRef, useState } from 'react'
import { type TextInputInstance } from 'react-native'
import { router } from 'expo-router'
import { SocialSignIn } from '@/components/SocialSignIn'
import { Button, Field, Notice, Screen, T } from '@/components/ui'
import { messageOf } from '@/lib/api'
import { useAuth } from '@/lib/auth'

export default function SignIn() {
  const { signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ready = /\S+@\S+\.\S+/.test(email) && password.length >= 8
  const passwordRef = useRef<TextInputInstance>(null)

  async function submit() {
    if (!ready || busy) return
    setBusy(true)
    setError('')
    try {
      await signIn(email, password)
    } catch (err) {
      setError(messageOf(err))
      setBusy(false)
    }
  }

  return (
    <Screen>
      <T kind="display">Welcome back.</T>
      <T tone="muted">Use the same account as on the NightKlass website.</T>
      <SocialSignIn />
      {!!error && <Notice>{error}</Notice>}
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="username"
        autoComplete="email"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <Field
        ref={passwordRef}
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        textContentType="password"
        autoComplete="current-password"
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
      />
      <Button label="Sign in" onPress={() => void submit()} disabled={!ready} busy={busy} />
      <Button
        label="Forgot your password?"
        kind="quiet"
        onPress={() => router.push('/forgot-password')}
      />
    </Screen>
  )
}
