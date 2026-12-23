import { useState } from 'react'
import { router } from 'expo-router'
import { Button, Field, Notice, Screen, T } from '@/components/ui'
import { messageOf, publicPost } from '@/lib/api'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const ready = /\S+@\S+\.\S+/.test(email)

  async function submit() {
    if (!ready || busy) return
    setBusy(true)
    setError('')
    try {
      await publicPost('/auth/forgot-password', { email: email.trim(), app: 'nightklass' })
      setSent(true)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }
  if (sent)
    return (
      <Screen>
        <T kind="display">Check your email.</T>
        <T tone="muted">
          If {email.trim()} has an account, a link to set a new password is on its way. It works for
          30 minutes.
        </T>
        <Button label="Back to sign in" onPress={() => router.back()} />
      </Screen>
    )
  return (
    <Screen>
      <T kind="display">Reset your password.</T>
      <T tone="muted">We’ll email you a link to set a new one.</T>
      {!!error && <Notice>{error}</Notice>}
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
        returnKeyType="send"
        onSubmitEditing={() => void submit()}
      />
      <Button label="Send the link" onPress={() => void submit()} disabled={!ready} busy={busy} />
    </Screen>
  )
}
