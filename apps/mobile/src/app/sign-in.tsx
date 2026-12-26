import { useRef, useState } from 'react'
import { View, type TextInputInstance } from 'react-native'
import { router } from 'expo-router'
import { SocialSignIn } from '@/components/SocialSignIn'
import { TextLink } from '@/components/TextLink'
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
      <View style={{ gap: 6, marginBottom: 8 }}>
        <T kind="display">Welcome back.</T>
        <T tone="muted">Sign in to pick up where you left off.</T>
      </View>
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
      <View>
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
        <TextLink label="Forgot password?" right onPress={() => router.push('/forgot-password')} />
      </View>
      {!!error && <Notice>{error}</Notice>}
      <Button label="Sign in" onPress={() => void submit()} disabled={!ready} busy={busy} />
      <SocialSignIn />
      <TextLink
        lead="New to NightKlass?"
        label="Create an account"
        onPress={() => router.replace('/sign-up')}
      />
    </Screen>
  )
}
