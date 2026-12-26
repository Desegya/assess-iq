import { useEffect } from 'react'
import { View } from 'react-native'
import { router } from 'expo-router'
import { openBrowserAsync } from 'expo-web-browser'
import { Button, Icon, Screen, T, type IconName } from '@/components/ui'
import { answerAi } from '@/lib/ai-permission'
import { SITE_URL } from '@/lib/config'
import { useColors } from '@/lib/theme'

const SENT: { icon: IconName; text: string }[] = [
  { icon: 'school-outline', text: 'Your courses, topics, school, programme and level' },
  { icon: 'document-text-outline', text: 'Notes, outlines and photos you add' },
  { icon: 'chatbubble-ellipses-outline', text: 'Questions you ask and written answers you give' },
]

export default function AiPermission() {
  const c = useColors()
  // Swiping the screen away is a no. Does nothing when a button has already answered
  useEffect(() => () => answerAi(false), [])
  const choose = (allowed: boolean) => {
    answerAi(allowed)
    router.back()
  }
  return (
    <Screen>
      <T kind="display">Can we use AI to help you study?</T>
      <T>
        NightKlass uses AI from OpenAI, a separate company, to write lessons and quizzes, answer
        your questions, read your notes and mark written answers.
      </T>
      <View style={{ gap: 14, marginVertical: 6 }}>
        <T kind="strong">What we send to OpenAI when you use these</T>
        {SENT.map(({ icon, text }) => (
          <View key={text} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Icon name={icon} size={21} color={c.accent} />
            <T style={{ flex: 1 }}>{text}</T>
          </View>
        ))}
      </View>
      <T tone="muted">
        We don’t add your name, email or password. Leave personal details out of your notes and
        questions.
      </T>
      <T tone="muted">
        Without AI you can still read your lessons, review flashcards and follow your plan. You can
        change this any time on your account page.
      </T>
      <View style={{ gap: 8, marginTop: 8 }}>
        <Button label="Allow AI" onPress={() => choose(true)} />
        <Button label="Not now" kind="secondary" onPress={() => choose(false)} />
        <Button
          label="Read the privacy notice"
          kind="quiet"
          onPress={() => void openBrowserAsync(`${SITE_URL}/privacy`)}
        />
      </View>
    </Screen>
  )
}
