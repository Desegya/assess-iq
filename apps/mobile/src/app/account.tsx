import { useState } from 'react'
import { Alert, View } from 'react-native'
import Constants from 'expo-constants'
import { router } from 'expo-router'
import { openBrowserAsync } from 'expo-web-browser'
import { Button, Card, Choice, Field, Notice, Screen, T } from '@/components/ui'
import { api, messageOf } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { SITE_URL } from '@/lib/config'
import { useTheme } from '@/lib/theme'
import type { Profile } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

export default function Account() {
  const { user, signOut } = useAuth()
  const { look, setLook } = useTheme()
  const profile = useLoad<Profile>('/users/me/profile').data
  const [deleting, setDeleting] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const summary =
    profile?.studyPathway === 'EXAM_PREPARATION'
      ? 'WAEC and JAMB preparation'
      : [profile?.programme, profile?.currentLevel && `${profile.currentLevel} level`]
          .filter(Boolean)
          .join(' · ')

  async function remove() {
    setBusy(true)
    setError('')
    try {
      await api.del('/users/me', { password, confirmation: 'DELETE MY ACCOUNT' })
      await signOut()
    } catch (err) {
      setError(messageOf(err))
      setBusy(false)
    }
  }

  return (
    <Screen>
      <Card>
        <T kind="title">{user?.name}</T>
        <T kind="small" tone="muted">
          {user?.email}
        </T>
      </Card>
      <Card onPress={() => router.push('/profile')}>
        <T kind="strong">What you study</T>
        <T kind="small" tone="muted">
          {summary || 'Add your programme and level'}
        </T>
      </Card>
      <Card>
        <Choice
          label="Appearance"
          value={look}
          onChange={setLook}
          options={[
            { value: 'system', label: 'Match phone' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </Card>
      <Button
        label="Privacy notice"
        kind="secondary"
        onPress={() => void openBrowserAsync(`${SITE_URL}/privacy`)}
      />
      <Button
        label="Sign out"
        kind="secondary"
        onPress={() =>
          Alert.alert('Sign out?', 'You’ll need your password to sign in again.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
          ])
        }
      />
      {deleting ? (
        <Card style={{ gap: 14 }}>
          <T kind="heading">Delete your account?</T>
          <T kind="small" tone="muted">
            This removes your courses, lessons, quizzes and progress for good, on the website too.
            It can’t be undone.
          </T>
          <Field
            label="Your password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
          />
          {!!error && <Notice>{error}</Notice>}
          <View style={{ gap: 8 }}>
            <Button
              label="Delete my account"
              kind="danger"
              disabled={!password}
              busy={busy}
              onPress={() => void remove()}
            />
            <Button
              label="Keep my account"
              kind="quiet"
              disabled={busy}
              onPress={() => setDeleting(false)}
            />
          </View>
        </Card>
      ) : (
        <Button label="Delete my account" kind="quiet" onPress={() => setDeleting(true)} />
      )}
      <T kind="small" tone="muted" center>
        NightKlass {Constants.expoConfig?.version} · Gemnol Technologies Ltd
      </T>
    </Screen>
  )
}
