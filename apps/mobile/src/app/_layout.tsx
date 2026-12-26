import { useEffect } from 'react'
import {
  useFonts,
  Geist_400Regular,
  Geist_500Medium,
  Geist_600SemiBold,
} from '@expo-google-fonts/geist'
import { InstrumentSerif_400Regular } from '@expo-google-fonts/instrument-serif'
import { LogBox, Pressable } from 'react-native'
import { router, Stack, usePathname } from 'expo-router'
import { Icon } from '@/components/ui'
import { UpdateScreen } from '@/components/UpdateScreen'
import * as SplashScreen from 'expo-splash-screen'
import { useLastNotificationResponse } from 'expo-notifications'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { AuthProvider, useAuth } from '@/lib/auth'
import { destinationOf } from '@/lib/reminders'
import { font, ThemeProvider, useColors } from '@/lib/theme'
import { useMustUpdate } from '@/lib/use-must-update'

void SplashScreen.preventAutoHideAsync()
// Expo sends a web view its content twice; the early copy can arrive before the view exists
LogBox.ignoreLogs(["Unable to find the 'DomWebView' view"])

export default function RootLayout() {
  const [loaded, failed] = useFonts({
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    InstrumentSerif_400Regular,
  })
  if (!loaded && !failed) return null
  return (
    <ThemeProvider>
      <AuthProvider>
        <Screens />
      </AuthProvider>
    </ThemeProvider>
  )
}

function Screens() {
  const { user } = useAuth()
  const c = useColors()
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(c.page)
  }, [c.page])
  useEffect(() => {
    if (user !== undefined) void SplashScreen.hideAsync()
  }, [user])
  const response = useLastNotificationResponse()
  const tapped = response?.notification.request.identifier
  const target = destinationOf(response)
  const signedIn = !!user
  useEffect(() => {
    if (tapped && signedIn) router.push(target)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tapped, signedIn])
  const tooOld = useMustUpdate()
  const path = usePathname()
  // A mock keeps its clock running and a quiz its answers, so let them finish first
  const busy = path.startsWith('/exams/mock/') || path.endsWith('/quiz')
  if (user === undefined) return null
  if (tooOld && !busy)
    return (
      <>
        <StatusBar style={c.dark ? 'light' : 'dark'} />
        <UpdateScreen />
      </>
    )

  return (
    <>
      <StatusBar style={c.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.page },
          headerShadowVisible: false,
          headerTintColor: c.accent,
          headerTitleStyle: { fontFamily: font.bold, color: c.ink, fontSize: 16 },
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: c.page },
        }}
      >
        <Stack.Protected guard={!!user} redirectTo="welcome">
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="profile"
            options={{ title: 'What you study', presentation: 'modal', headerLeft: Close }}
          />
          <Stack.Screen name="downloads" options={{ title: '' }} />
          <Stack.Screen name="account" options={{ title: 'Account', presentation: 'card' }} />
          <Stack.Screen
            name="courses/new"
            options={{ title: 'Add a course', presentation: 'modal', headerLeft: Close }}
          />
          <Stack.Screen
            name="courses/edit"
            options={{ title: 'Edit course', presentation: 'modal', headerLeft: Close }}
          />
          <Stack.Screen name="plan/index" options={{ title: 'Study plan' }} />
          <Stack.Screen
            name="plan/edit"
            options={{ title: 'Plan your week', presentation: 'modal', headerLeft: Close }}
          />
          <Stack.Screen name="courses/[id]" options={{ title: '' }} />
          <Stack.Screen name="topics/[id]/index" options={{ title: '' }} />
          <Stack.Screen
            name="topics/[id]/options"
            options={{ title: 'This lesson', presentation: 'modal', headerLeft: Close }}
          />
          <Stack.Screen name="exams/index" options={{ title: 'WAEC and JAMB' }} />
          <Stack.Screen
            name="exams/edit"
            options={{ title: 'My exam', presentation: 'modal', headerLeft: Close }}
          />
          <Stack.Screen name="exams/dates" options={{ title: 'Exam dates' }} />
          <Stack.Screen name="exams/subject" options={{ title: '' }} />
          <Stack.Screen name="exams/mocks" options={{ title: 'Timed mocks' }} />
          <Stack.Screen name="exams/mock/[id]" options={{ title: '' }} />
          <Stack.Screen name="gpa" options={{ title: 'My grades' }} />
          <Stack.Screen name="topics/[id]/quiz" options={{ title: 'Quiz' }} />
          <Stack.Screen
            name="ask"
            options={{ title: 'Ask a question', presentation: 'modal', headerLeft: Close }}
          />
        </Stack.Protected>
        <Stack.Protected guard={!user} redirectTo="(tabs)">
          <Stack.Screen name="welcome" options={{ headerShown: false }} />
          <Stack.Screen name="sign-in" options={{ title: '' }} />
          <Stack.Screen name="sign-up" options={{ title: '' }} />
          <Stack.Screen name="finish-sign-in" options={{ title: '' }} />
          <Stack.Screen name="forgot-password" options={{ title: '' }} />
        </Stack.Protected>
      </Stack>
    </>
  )
}

function Close() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Close"
      hitSlop={10}
      onPress={() => router.back()}
      style={{ padding: 6 }}
    >
      <Icon name="close" size={24} />
    </Pressable>
  )
}
