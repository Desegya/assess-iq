import { useCallback, useState } from 'react'
import { Alert, Linking, StyleSheet, Switch, View } from 'react-native'
import Constants from 'expo-constants'
import { router } from 'expo-router'
import { openBrowserAsync } from 'expo-web-browser'
import { PickDate } from '@/components/PickDate'
import { Group, Row, Segments } from '@/components/Settings'
import { Button, Icon, Notice, Screen, T } from '@/components/ui'
import { aiAllowed, askForAi, setAiAllowed } from '@/lib/ai-permission'
import { sendWork } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { SITE_URL } from '@/lib/config'
import { box, useOffline } from '@/lib/offline'
import { reminderSetting, setReminder, type Reminder } from '@/lib/reminders'
import { useTheme } from '@/lib/theme'
import type { Profile } from '@/lib/types'
import { useOnFocus } from '@/lib/use-focus'
import { useLoad } from '@/lib/use-load'

export default function Account() {
  const { user, signOut } = useAuth()
  const { pending } = useOffline()
  const [reminder, setLocal] = useState(reminderSetting)
  const [refused, setRefused] = useState(false)
  const [ai, setAi] = useState(aiAllowed)
  // It can also be allowed from another screen
  useOnFocus(useCallback(() => setAi(aiAllowed()), []))
  const { colors: c, look, setLook } = useTheme()
  const profile = useLoad<Profile>('/users/me/profile').data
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
  async function changeAi(on: boolean) {
    if (!on) setAiAllowed(false)
    setAi(on && (await askForAi()))
  }
  async function leave() {
    // Last chance to send unsent work, since signing out clears this phone
    if (pending) await sendWork()
    const unsent = box?.queue.length ?? 0
    Alert.alert(
      'Sign out?',
      unsent
        ? `${unsent} finished ${unsent === 1 ? 'thing hasn’t' : 'things haven’t'} been sent yet, and signing out would lose ${unsent === 1 ? 'it' : 'them'}. Connect to the internet first if you can.`
        : 'This also removes courses saved on this device.',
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
  const web = <Icon name="open-outline" size={17} color={c.muted} />

  return (
    <Screen>
      <View style={styles.head}>
        <View
          style={[styles.avatar, { backgroundColor: c.tintStrong }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <T kind="title" tone="accent" maxFontSizeMultiplier={1}>
            {user?.name.trim()[0]?.toUpperCase()}
          </T>
        </View>
        <View style={{ flex: 1 }}>
          <T kind="title">{user?.name}</T>
          <T kind="small" tone="muted">
            {user?.email}
          </T>
        </View>
      </View>

      <Group title="Your study">
        <Row
          icon="school-outline"
          label="What you study"
          detail={summary || 'Add your programme and level'}
          onPress={() => router.push('/profile')}
        />
        <Row
          icon="cloud-download-outline"
          label="Offline study"
          detail={pending ? `${pending} waiting to send` : 'Courses saved on this device'}
          onPress={() => router.push('/downloads')}
        />
      </Group>

      <Group title="Reminders">
        <Row
          icon="notifications-outline"
          label="Daily reminder"
          detail="What’s due, exams coming up, and streaks about to end. Two a day at most."
          end={
            <Switch
              accessibilityLabel="Daily reminder"
              value={reminder.on}
              onValueChange={(on) => void remind({ ...reminder, on })}
              trackColor={{ true: c.button, false: c.lineStrong }}
              thumbColor="#fff"
            />
          }
        />
        {reminder.on && (
          <View style={{ padding: 16 }}>
            <PickDate
              label="Remind me at"
              mode="time"
              value={reminder.time}
              onChange={(time) => void remind({ ...reminder, time })}
            />
          </View>
        )}
      </Group>
      {refused && (
        <View style={{ gap: 4 }}>
          <Notice tone="warn">Your device is blocking notifications from NightKlass.</Notice>
          <Button
            label="Open device settings"
            kind="quiet"
            onPress={() => void Linking.openSettings()}
          />
        </View>
      )}

      <Group title="Appearance">
        <Segments
          label="Appearance"
          value={look}
          onChange={setLook}
          options={[
            { value: 'system', label: 'Match device', icon: 'phone-portrait-outline' },
            { value: 'light', label: 'Light', icon: 'sunny-outline' },
            { value: 'dark', label: 'Dark', icon: 'moon-outline' },
          ]}
        />
      </Group>

      <Group title="Privacy and account">
        <Row
          icon="sparkles-outline"
          label="Use AI"
          detail="Sends what you study to OpenAI to write lessons, answer questions and mark answers."
          end={
            <Switch
              accessibilityLabel="Use AI"
              value={ai}
              onValueChange={(on) => void changeAi(on)}
              trackColor={{ true: c.button, false: c.lineStrong }}
              thumbColor="#fff"
            />
          }
        />
        <Row
          icon="shield-checkmark-outline"
          label="Privacy notice"
          end={web}
          onPress={() => void openBrowserAsync(`${SITE_URL}/privacy`)}
        />
        <Row
          icon="help-circle-outline"
          label="Help and support"
          end={web}
          onPress={() => void openBrowserAsync(`${SITE_URL}/support`)}
        />
        <Row icon="log-out-outline" label="Sign out" end={null} onPress={() => void leave()} />
        <Row
          icon="trash-outline"
          label="Delete my account"
          danger
          onPress={() => router.push('/delete-account')}
        />
      </Group>

      <T kind="small" tone="muted" center>
        NightKlass {Constants.expoConfig?.version} · Gemnol Technologies Ltd
      </T>
    </Screen>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 4 },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
