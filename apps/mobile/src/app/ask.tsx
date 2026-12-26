import { useRef, useState } from 'react'
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Rich } from '@/components/Rich'
import { Earlier } from '@/components/Earlier'
import { Button, Loading, Notice, T } from '@/components/ui'
import { Centered, READING } from '@/components/Wide'
import { api, messageOf } from '@/lib/api'
import { font, useColors } from '@/lib/theme'

interface Message {
  role: 'user' | 'assistant'
  content: string
}
type Params = {
  courseId: string
  topicId?: string
  lessonId?: string
  about?: string
  quote?: string
}

export default function Ask() {
  const { courseId, topicId, lessonId, about, quote: opened } = useLocalSearchParams<Params>()
  const c = useColors()
  const inset = useSafeAreaInsets()
  const [messages, setMessages] = useState<Message[]>([])
  const [quote, setQuote] = useState(opened ?? '')
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const list = useRef<ScrollViewInstance>(null)

  async function send() {
    const message = input.trim()
    if (!message || busy) return
    const before = messages
    setMessages([...before, { role: 'user', content: message }])
    setInput('')
    setBusy(true)
    setError('')
    try {
      const { reply } = await api.post<{ reply: string }>(`/study/courses/${courseId}/chat`, {
        message,
        ...(topicId && { topicId }),
        ...(lessonId && { lessonId }),
        ...(quote && { selectedText: quote }),
        history: before
          .slice(-20)
          .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) })),
      })
      setMessages([
        ...before,
        { role: 'user', content: message },
        { role: 'assistant', content: reply },
      ])
    } catch (err) {
      // Give the question back so it need not be typed again
      setMessages(before)
      setInput(message)
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.page }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 110 : 0}
    >
      <ScrollView
        ref={list}
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: 20,
          gap: 14,
          width: '100%',
          maxWidth: READING,
          alignSelf: 'center',
        }}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => messages.length && list.current?.scrollToEnd({ animated: true })}
      >
        {!messages.length && (
          <>
            <T kind="title">What’s not clear?</T>
            <T tone="muted">
              {about ? `Ask anything about ${about}.` : 'Ask anything about this course.'}
            </T>
            <Earlier courseId={courseId} topicId={topicId} />
          </>
        )}
        {messages.map((m, i) =>
          m.role === 'user' ? (
            <View
              key={i}
              style={{
                alignSelf: 'flex-end',
                maxWidth: '88%',
                backgroundColor: c.button,
                borderRadius: 18,
                padding: 14,
              }}
            >
              <T tone="onButton">{m.content}</T>
            </View>
          ) : (
            <View
              key={i}
              style={{
                backgroundColor: c.surface,
                borderColor: c.line,
                borderWidth: 1,
                borderRadius: 18,
                padding: 16,
              }}
            >
              <Rich>{m.content}</Rich>
            </View>
          ),
        )}
        {busy && <Loading rows={1} />}
        {!!error && <Notice>{error}</Notice>}
      </ScrollView>
      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: c.line,
          backgroundColor: c.surface,
          padding: 12,
          paddingBottom: Math.max(12, inset.bottom),
        }}
      >
        <Centered style={{ gap: 10 }}>
          {!!quote && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                backgroundColor: c.tint,
                borderRadius: 12,
                paddingLeft: 12,
              }}
            >
              <T
                kind="small"
                tone="muted"
                numberOfLines={2}
                style={{ flex: 1, paddingVertical: 8 }}
              >
                “{quote}”
              </T>
              <Button label="Remove" kind="quiet" onPress={() => setQuote('')} />
            </View>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <TextInput
              accessibilityLabel="Your question"
              placeholder="Type your question"
              placeholderTextColor={c.muted}
              value={input}
              onChangeText={setInput}
              multiline
              maxLength={2000}
              style={{
                flex: 1,
                minHeight: 50,
                maxHeight: 140,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: c.lineStrong,
                paddingHorizontal: 14,
                paddingVertical: 13,
                fontFamily: font.regular,
                fontSize: 16,
                color: c.ink,
              }}
            />
            <Button label="Send" onPress={() => void send()} disabled={!input.trim() || busy} />
          </View>
        </Centered>
      </View>
    </KeyboardAvoidingView>
  )
}
