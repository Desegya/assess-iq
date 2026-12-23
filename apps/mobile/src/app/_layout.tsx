import { useEffect } from 'react'
import { useFonts, Geist_400Regular, Geist_500Medium, Geist_600SemiBold } from '@expo-google-fonts/geist'
import { InstrumentSerif_400Regular } from '@expo-google-fonts/instrument-serif'
import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { AuthProvider, useAuth } from '@/lib/auth'
import { font, ThemeProvider, useColors } from '@/lib/theme'

void SplashScreen.preventAutoHideAsync()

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
  if (user === undefined) return null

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
          <Stack.Screen name="profile" options={{ title: 'What you study' }} />
          <Stack.Screen name="account" options={{ title: 'Account' }} />
          <Stack.Screen name="courses/new" options={{ title: 'Add a course', presentation: 'modal' }} />
          <Stack.Screen name="courses/[id]" options={{ title: '' }} />
          <Stack.Screen name="topics/[id]/index" options={{ title: '' }} />
          <Stack.Screen name="topics/[id]/quiz" options={{ title: 'Quiz' }} />
          <Stack.Screen name="ask" options={{ title: 'Ask a question', presentation: 'modal' }} />
        </Stack.Protected>
        <Stack.Protected guard={!user} redirectTo="(tabs)">
          <Stack.Screen name="welcome" options={{ headerShown: false }} />
          <Stack.Screen name="sign-in" options={{ title: '' }} />
          <Stack.Screen name="sign-up" options={{ title: '' }} />
          <Stack.Screen name="forgot-password" options={{ title: '' }} />
        </Stack.Protected>
      </Stack>
    </>
  )
}
