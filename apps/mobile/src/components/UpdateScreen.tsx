import { useState } from 'react'
import { Image, Linking, Platform, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { STORE_LINKS } from '@/lib/config'
import { useColors } from '@/lib/theme'
import { Button, Notice, T } from './ui'

/** Shown instead of the app when the server no longer supports this version. */
export function UpdateScreen() {
  const c = useColors()
  const inset = useSafeAreaInsets()
  const [failed, setFailed] = useState(false)
  const store = Platform.OS === 'ios' ? 'App Store' : 'Play Store'

  async function open() {
    setFailed(false)
    for (const link of Platform.OS === 'ios' ? STORE_LINKS.ios : STORE_LINKS.android) {
      try {
        await Linking.openURL(link)
        return
      } catch {
        // Phones without the store app still open the web page
      }
    }
    setFailed(true)
  }

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: c.page,
        paddingHorizontal: 24,
        paddingTop: inset.top + 24,
        paddingBottom: inset.bottom + 20,
      }}
    >
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          gap: 16,
          width: '100%',
          maxWidth: 512,
          alignSelf: 'center',
        }}
      >
        <Image
          source={
            c.dark ? require('@/assets/brand/mark-light.png') : require('@/assets/brand/mark.png')
          }
          style={{ width: 56, height: 56 }}
          accessibilityIgnoresInvertColors
        />
        <T kind="display">Time to update NightKlass</T>
        <T>This version no longer works with NightKlass. Update it to carry on studying.</T>
        <T tone="muted">Your saved courses and finished work stay on this device.</T>
        {failed && (
          <Notice tone="bad">Open the {store} and search for NightKlass to update it.</Notice>
        )}
      </View>
      <View style={{ width: '100%', maxWidth: 512, alignSelf: 'center' }}>
        <Button label={`Open the ${store}`} onPress={() => void open()} />
      </View>
    </View>
  )
}
