import { openBrowserAsync } from 'expo-web-browser'
import { SITE_URL } from '@/lib/config'
import { T } from './ui'

/** What creating an account means. The same words however someone signs up. */
export function Agreement() {
  const link = (path: string, label: string) => (
    <T
      kind="small"
      tone="accent"
      accessibilityRole="link"
      onPress={() => void openBrowserAsync(`${SITE_URL}/${path}`)}
    >
      {label}
    </T>
  )
  return (
    <T kind="small" tone="muted" center>
      By creating an account you agree to the {link('terms', 'terms of use')} and the{' '}
      {link('privacy', 'privacy notice')}. If you are under 18, a parent or guardian has agreed too.
    </T>
  )
}
