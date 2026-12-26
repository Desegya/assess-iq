import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SocialSignIn } from '@/components/SocialSignIn'
import { Button, T } from '@/components/ui'
import { font, useColors } from '@/lib/theme'

export default function Welcome() {
  const c = useColors()
  const inset = useSafeAreaInsets()
  return (
    <ScrollView
      style={{ backgroundColor: c.page }}
      // Fills the screen; only scrolls on a small phone with very large text
      alwaysBounceVertical={false}
      contentContainerStyle={[
        styles.page,
        { paddingTop: inset.top + 24, paddingBottom: inset.bottom + 20 },
      ]}
    >
      <View style={styles.brand}>
        <Image
          source={
            c.dark ? require('@/assets/brand/mark-light.png') : require('@/assets/brand/mark.png')
          }
          style={{ width: 34, height: 34 }}
          accessibilityIgnoresInvertColors
        />
        <T kind="heading" accessibilityRole="text">
          NightKlass
        </T>
      </View>
      <View style={{ flexGrow: 1, justifyContent: 'center', gap: 14, paddingVertical: 24 }}>
        <T kind="display" maxFontSizeMultiplier={1.15} style={{ fontSize: 46, lineHeight: 49 }}>
          Your night class, in your pocket.
        </T>
        <T tone="muted" maxFontSizeMultiplier={1.4}>
          Lessons, quizzes and a study plan made for your own courses.
        </T>
      </View>
      <View style={{ gap: 16 }}>
        <Button label="Create a free account" onPress={() => router.push('/sign-up')} />
        <SocialSignIn compact />
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Sign in to an account you already have"
          onPress={() => router.push('/sign-in')}
          style={({ pressed }) => ({
            minHeight: 44,
            justifyContent: 'center',
            opacity: pressed ? 0.55 : 1,
          })}
        >
          <T kind="small" tone="muted" center>
            Already have an account?{' '}
            <T kind="small" tone="accent" style={{ fontFamily: font.bold }}>
              Sign in
            </T>
          </T>
        </Pressable>
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 24, width: '100%', maxWidth: 560, alignSelf: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
})
