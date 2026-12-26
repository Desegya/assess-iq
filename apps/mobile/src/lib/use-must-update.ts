import { useEffect, useState } from 'react'
import { AppState, Platform } from 'react-native'
import { nativeBuildVersion } from 'expo-application'
import Constants, { ExecutionEnvironment } from 'expo-constants'
import { type AppConfig, isTooOld } from './app-version'
import { API_URL } from './config'

// Inside Expo Go the build number is Expo Go's own. EXPO_PUBLIC_APP_BUILD stands in while developing
const BUILD =
  process.env.EXPO_PUBLIC_APP_BUILD ||
  (Constants.executionEnvironment === ExecutionEnvironment.StoreClient ? null : nativeBuildVersion)

/** Whether this build is too old for the server. Offline or unsure counts as no, so study goes on. */
export function useMustUpdate() {
  const [must, setMust] = useState(false)
  useEffect(() => {
    let active = true
    const check = async () => {
      try {
        const res = await fetch(`${API_URL}/app/config`)
        if (!res.ok) return
        const config = (await res.json()) as AppConfig
        if (active) setMust(isTooOld(config, Platform.OS, BUILD))
      } catch {
        // No connection: ask again next time
      }
    }
    void check()
    const opened = AppState.addEventListener('change', (now) => now === 'active' && void check())
    return () => {
      active = false
      opened.remove()
    }
  }, [])
  return must
}
