import { useRef, useState } from 'react'
import { View, type TextInputInstance } from 'react-native'
import { router } from 'expo-router'
import { Agreement } from '@/components/Agreement'
import { SocialSignIn } from '@/components/SocialSignIn'
import { TextLink } from '@/components/TextLink'
import { Button, Field, Notice, Screen, T } from '@/components/ui'
import { messageOf } from '@/lib/api'
import { useAuth } from '@/lib/auth'

export default function SignUp() {
  const { signUp } = useAuth()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const emailRef = useRef<TextInputInstance>(null)
  const passwordRef = useRef<TextInputInstance>(null)
  const ready = name.trim().length >= 2 && /\S+@\S+\.\S+/.test(email) && password.length >= 8

  async function submit() {
    if (!ready || busy) return
    setBusy(true)
    setError('')
    try {
      await signUp(name, email, password)
    } catch (err) {
      setError(messageOf(err))
      setBusy(false)
    }
  }

  return (
    <Screen>
      <View style={{ gap: 6, marginBottom: 8 }}>
        <T kind="display">Let’s get you started.</T>
        <T tone="muted">One free account for your device and the web.</T>
      </View>
      <Field
        label="Your name"
        value={name}
        onChangeText={setName}
        textContentType="name"
        autoComplete="name"
        autoCapitalize="words"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => emailRef.current?.focus()}
      />
      <Field
        ref={emailRef}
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
        hint="At least 8 characters."
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        textContentType="newPassword"
        autoComplete="new-password"
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
      />
      {!!error && <Notice>{error}</Notice>}
      <Button
        label="Create my account"
        onPress={() => void submit()}
        disabled={!ready}
        busy={busy}
      />
      <Agreement />
      <SocialSignIn />
      <TextLink
        lead="Already have an account?"
        label="Sign in"
        onPress={() => router.replace('/sign-in')}
      />
    </Screen>
  )
}
