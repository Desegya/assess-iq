import { useRef, useState } from 'react'
import { type TextInputInstance } from 'react-native'
import { openBrowserAsync } from 'expo-web-browser'
import { Button, Field, Notice, Screen, T } from '@/components/ui'
import { messageOf } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { SITE_URL } from '@/lib/config'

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
      <T kind="display">Let’s get you started.</T>
      <T tone="muted">Free, and it works on the website too.</T>
      {!!error && <Notice>{error}</Notice>}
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
      <Button
        label="Create my account"
        onPress={() => void submit()}
        disabled={!ready}
        busy={busy}
      />
      <T kind="small" tone="muted" center>
        By creating an account you agree to the{' '}
        <T
          kind="small"
          tone="accent"
          accessibilityRole="link"
          onPress={() => void openBrowserAsync(`${SITE_URL}/privacy`)}
        >
          privacy notice
        </T>
        .
      </T>
    </Screen>
  )
}
