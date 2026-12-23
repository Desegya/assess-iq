import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Appearance, useColorScheme } from 'react-native'
import * as SecureStore from 'expo-secure-store'

const light = {
  dark: false,
  page: '#fcfbfe',
  surface: '#ffffff',
  soft: '#f4f1f8',
  tint: '#f7f2ff',
  tintStrong: '#f0e7ff',
  line: '#eae6ef',
  lineStrong: '#ded7e8',
  lineTint: '#e6d8fb',
  ink: '#241f2e',
  muted: '#6b6172',
  accent: '#7545cf',
  button: '#7545cf',
  onButton: '#ffffff',
  good: '#047857',
  goodSoft: '#ecfdf5',
  warn: '#92400e',
  warnSoft: '#fffbeb',
  bad: '#b91c1c',
  badSoft: '#fef2f2',
}
export type Colors = typeof light
const dark: Colors = {
  dark: true,
  page: '#13101b',
  surface: '#1d1928',
  soft: '#231e30',
  tint: '#2a2240',
  tintStrong: '#382b57',
  line: '#322b42',
  lineStrong: '#453b59',
  lineTint: '#43356a',
  ink: '#f0ecf7',
  muted: '#aba2bb',
  accent: '#c4a8ff',
  button: '#7545cf',
  onButton: '#ffffff',
  good: '#6ee7b7',
  goodSoft: '#17352f',
  warn: '#fcd34d',
  warnSoft: '#372b1f',
  bad: '#fca5a5',
  badSoft: '#3a1f2a',
}

export const font = {
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  bold: 'Geist_600SemiBold',
  serif: 'InstrumentSerif_400Regular',
} as const

export type Look = 'system' | 'light' | 'dark'
const KEY = 'nightklass.look'
const ThemeContext = createContext<{
  colors: Colors
  look: Look
  setLook: (look: Look) => void
} | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const phone = useColorScheme()
  const [look, setLookState] = useState<Look>('system')

  useEffect(() => {
    void SecureStore.getItemAsync(KEY).then((saved) => {
      if (saved === 'light' || saved === 'dark') {
        setLookState(saved)
        Appearance.setColorScheme(saved)
      }
    })
  }, [])

  const value = useMemo(
    () => ({
      colors: (look === 'system' ? phone : look) === 'dark' ? dark : light,
      look,
      setLook: (next: Look) => {
        setLookState(next)
        // Keyboards, alerts and share sheets follow the same choice
        Appearance.setColorScheme(next === 'system' ? 'unspecified' : next)
        void SecureStore.setItemAsync(KEY, next)
      },
    }),
    [look, phone],
  )
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const value = useContext(ThemeContext)
  if (!value) throw new Error('ThemeProvider is missing')
  return value
}
export const useColors = () => useTheme().colors
