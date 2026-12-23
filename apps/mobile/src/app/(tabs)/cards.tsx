import { useCallback, useState } from 'react'
import { AccessibilityInfo, Pressable, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import { router, useFocusEffect } from 'expo-router'
import { Rich } from '@/components/Rich'
import { Bar, Button, Card, Empty, Loading, Notice, Screen, T } from '@/components/ui'
import { api, messageOf } from '@/lib/api'
import { useColors, type Colors } from '@/lib/theme'
import type { Flashcard } from '@/lib/types'

const RATINGS: {
  value: string
  label: string
  back: keyof Colors
  tone: 'bad' | 'warn' | 'good' | 'accent'
}[] = [
  { value: 'again', label: 'Again', back: 'badSoft', tone: 'bad' },
  { value: 'hard', label: 'Hard', back: 'warnSoft', tone: 'warn' },
  { value: 'good', label: 'Good', back: 'goodSoft', tone: 'good' },
  { value: 'easy', label: 'Easy', back: 'tint', tone: 'accent' },
]

export default function Cards() {
  const c = useColors()
  // The pile is fixed for the visit, so rating a card never reshuffles what is on screen
  const [cards, setCards] = useState<Flashcard[] | null>(null)
  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      setCards(await api.get<Flashcard[]>('/study/flashcards/due'))
      setIndex(0)
      setFlipped(false)
    } catch (err) {
      setError(messageOf(err))
    }
  }, [])
  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load]),
  )

  const card = cards?.[index]
  async function rate(rating: string) {
    if (!card || busy) return
    setBusy(true)
    setError('')
    try {
      await api.post(`/study/flashcards/${card.id}/review`, { rating })
      void Haptics.selectionAsync()
      setFlipped(false)
      setIndex(index + 1)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen top>
      <T kind="display">Cards</T>
      {!!error && <Notice retry={cards ? undefined : () => void load()}>{error}</Notice>}
      {!cards && !error && <Loading rows={2} />}
      {cards && !card && (
        <Empty
          icon="albums"
          title={index ? 'That’s all of them' : 'No cards due'}
          body={
            index
              ? `You went through ${index} card${index === 1 ? '' : 's'}. They’ll come back just before you forget them.`
              : 'After a quiz, turn the questions you missed into cards. They’ll show up here when it’s time to revise.'
          }
          action={
            <Button
              label="Go to my courses"
              kind="secondary"
              onPress={() => router.push('/courses')}
            />
          }
        />
      )}
      {card && cards && (
        <>
          <View style={{ gap: 8 }}>
            <T kind="small" tone="muted">
              {index + 1} of {cards.length}
              {card.topic ? ` · ${card.topic.name}` : ''}
            </T>
            <Bar percent={(index / cards.length) * 100} />
          </View>
          <Card style={{ minHeight: 300, justifyContent: 'center', padding: 24, gap: 18 }}>
            <Rich key={`${card.id}-front`} kind="strong" center>
              {card.front}
            </Rich>
            {flipped && (
              <>
                <View style={{ height: 1, backgroundColor: c.line }} />
                <Rich key={`${card.id}-back`} center>
                  {card.back}
                </Rich>
              </>
            )}
          </Card>
          {flipped ? (
            <View style={{ gap: 10 }}>
              <T kind="small" tone="muted" center>
                How well did you know it?
              </T>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {RATINGS.map((r) => (
                  <Pressable
                    key={r.value}
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => void rate(r.value)}
                    style={({ pressed }) => ({
                      flex: 1,
                      minHeight: 54,
                      borderRadius: 14,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: c[r.back] as string,
                      opacity: pressed || busy ? 0.6 : 1,
                    })}
                  >
                    <T kind="strong" tone={r.tone} maxFontSizeMultiplier={1.3}>
                      {r.label}
                    </T>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            <Button
              label="Show the answer"
              onPress={() => {
                setFlipped(true)
                AccessibilityInfo.announceForAccessibility(`Answer: ${card.back}`)
              }}
            />
          )}
        </>
      )}
    </Screen>
  )
}
