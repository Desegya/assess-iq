import { useState } from 'react'
import { Alert, View } from 'react-native'
import Constants from 'expo-constants'
import { router } from 'expo-router'
import { openBrowserAsync } from 'expo-web-browser'
import { Button, Card, Choice, Field, Notice, Screen, T } from '@/components/ui'
import { api, messageOf, sendWork, publicPost } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { SocialButtons } from '@/components/SocialButtons'
import { PickDate } from '@/components/PickDate'
import { SITE_URL } from '@/lib/config'
import { box, useOffline } from '@/lib/offline'
import { reminderSetting, setReminder, type Reminder } from '@/lib/reminders'
import { canUse, type SocialProvider } from '@/lib/social'
import { useTheme } from '@/lib/theme'
import type { Profile } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

export default function Account() {
  const { user, signOut } = useAuth()
  const { pending } = useOffline()
  const [reminder, setLocal] = useState(reminderSetting)
  const [refused, setRefused] = useState(false)
  const { look, setLook } = useTheme()
  const profile = useLoad<Profile>('/users/me/profile').data
  const me = useLoad<{ hasPassword: boolean; signInWith: SocialProvider[] }>('/auth/me').data
  const noPassword = me?.hasPassword === false
  const providers = me?.signInWith?.filter((p) => canUse[p]) ?? []
  const [mailed, setMailed] = useState(false)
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

  async function remind(next: Reminder) {
    const before = reminder
    setLocal(next)
    const allowed = await setReminder(next)
    setRefused(!allowed)
    if (!allowed) setLocal({ ...before, on: false })
  }
  async function leave() {
    // Last chance to send unsent work, since signing out clears this phone
    if (pending) await sendWork()
    const unsent = box?.queue.length ?? 0
    Alert.alert(
      'Sign out?',
      unsent
        ? `${unsent} finished ${unsent === 1 ? 'thing hasn’t' : 'things haven’t'} been sent yet, and signing out would lose ${unsent === 1 ? 'it' : 'them'}. Connect to the internet first if you can.`
        : 'This also removes courses saved on this phone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: unsent ? 'Sign out anyway' : 'Sign out',
          style: 'destructive',
          onPress: () => void signOut(),
        },
      ],
    )
  }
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
      <Card onPress={() => router.push('/downloads')}>
        <T kind="strong">Offline study</T>
        <T kind="small" tone="muted">
          {pending ? `${pending} waiting to send` : 'Courses saved on this phone'}
        </T>
      </Card>
      <Card style={{ gap: 14 }}>
        <Choice
          label="Daily reminder"
          value={reminder.on ? 'on' : 'off'}
          onChange={(value) => void remind({ ...reminder, on: value === 'on' })}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'on', label: 'On' },
          ]}
        />
        <T kind="small" tone="muted">
          What’s due, exams coming up, and a call before a streak ends. Never more than two a day.
        </T>
        {reminder.on && (
          <PickDate
            label="Remind me at"
            mode="time"
            value={reminder.time}
            onChange={(time) => void remind({ ...reminder, time })}
          />
        )}
        {refused && (
          <Notice tone="warn">
            Your phone is blocking notifications. Allow them for NightKlass in its settings.
          </Notice>
        )}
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
      <Button label="Sign out" kind="secondary" onPress={() => void leave()} />
      {deleting ? (
        <Card style={{ gap: 14 }}>
          <T kind="heading">Delete your account?</T>
          <T kind="small" tone="muted">
            This removes your courses, lessons, quizzes and progress for good, on the website too.
            It can’t be undone.
          </T>
          {noPassword ? (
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
                  You sign in with an account this phone can’t check. Set a password first, so we
                  know it’s you.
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
            {!noPassword && (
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
