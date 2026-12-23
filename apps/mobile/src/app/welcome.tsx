import { Image, StyleSheet, View } from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SocialSignIn } from '@/components/SocialSignIn'
import { Button, Icon, T, type IconName } from '@/components/ui'
import { useColors } from '@/lib/theme'

const POINTS: { icon: IconName; text: string }[] = [
  { icon: 'book-outline', text: 'Lessons made for your own courses' },
  { icon: 'play-circle-outline', text: 'Diagrams that explain themselves' },
  { icon: 'checkmark-done-outline', text: 'Quizzes that show what to revise' },
]

export default function Welcome() {
  const c = useColors()
  const inset = useSafeAreaInsets()
  return (
    <View
      style={[
        styles.page,
        { backgroundColor: c.page, paddingTop: inset.top + 24, paddingBottom: inset.bottom + 20 },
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
      <View style={{ flex: 1, justifyContent: 'center', gap: 28 }}>
        <T kind="display" style={{ fontSize: 50, lineHeight: 52 }}>
          Your night class, in your pocket.
        </T>
        <View style={{ gap: 16 }}>
          {POINTS.map((point) => (
            <View key={point.icon} style={styles.point}>
              <View style={[styles.icon, { backgroundColor: c.tintStrong }]}>
                <Icon name={point.icon} size={21} />
              </View>
              <T style={{ flex: 1 }}>{point.text}</T>
            </View>
          ))}
        </View>
      </View>
      <View style={{ gap: 10 }}>
        <SocialSignIn divider={false} />
        <Button label="Create a free account" onPress={() => router.push('/sign-up')} />
        <Button
          label="I already have an account"
          kind="secondary"
          onPress={() => router.push('/sign-in')}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 24, width: '100%', maxWidth: 560, alignSelf: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  point: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
})
