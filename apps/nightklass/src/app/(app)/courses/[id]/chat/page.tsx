'use client'

import { MathText } from '@/components/product/MathText'
import { ChatMarkdown } from '@/components/product/ChatMarkdown'
import { QuestionHistory } from '@/components/product/QuestionHistory'
import { useEffect, useRef, useState, use as usePromise } from 'react'
import Link from 'next/link'
import { Icon } from '@/components/product/Icon'
import { StudyArtwork } from '@/components/product/StudyArtwork'
import { useApi } from '@/hooks/use-api'
import { submitOnEnter } from '@/lib/submit-on-enter'

interface Course {
  id: string
  title: string
}

interface Message {
  role: 'user' | 'assistant'
  content: string
  source?: 'ai' | 'general' | 'fallback'
  questionId?: string | null
}

const SUGGESTED_PROMPTS = [
  'What topics does this course usually cover?',
  "Explain the hardest topic like I'm in a hurry",
  'Quiz me on the basics',
]

export default function CourseChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = usePromise(params)
  const api = useApi()

  const [course, setCourse] = useState<Course | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    api
      .get<Course>(`/courses/${id}`)
      .then(setCourse)
      .catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    if (!messages.length) return
    bottomRef.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    })
  }, [messages])

  async function handleSend(e: React.FormEvent) {
    e.preventDefault()
    const message = input.trim()
    if (!message || sending) return

    setError(null)
    setInput('')
    const history = messages.slice(-20).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }))
    setMessages((prev) => [...prev, { role: 'user', content: message }])
    setSending(true)

    try {
      const result = await api.post<{
        source: 'ai' | 'general' | 'fallback'
        reply: string
        questionId?: string | null
      }>(
        `/study/courses/${id}/chat`,
        {
          message,
          history,
        },
      )
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: result.reply,
          source: result.source,
          questionId: result.questionId,
        },
      ])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach the study buddy')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="mx-auto flex h-[calc(100dvh-215px-env(safe-area-inset-bottom))] min-h-[460px] max-w-4xl flex-col lg:h-[calc(100dvh-160px)]">
      <div className="mb-4">
        <Link href={`/courses/${id}`} className="text-sm text-violet-600 font-semibold">
          ← Back to {course?.title ?? 'course'}
        </Link>
        <h1 className="font-heading text-2xl font-bold text-slate-900 mt-2">Ask AI</h1>
        <p className="text-slate-400 text-sm mt-1">
          Answers use your uploaded materials when you have them, and general course knowledge when
          you don&apos;t.
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto space-y-5 rounded-2xl border border-nk-line bg-white px-4 py-6 sm:px-6">
        <QuestionHistory
          courseId={id}
          excludeIds={messages.flatMap((message) => message.questionId ?? [])}
          open={messages.length === 0}
        />
        {messages.length === 0 && (
          <div className="py-6 text-center">
            <StudyArtwork variant="chat" className="mx-auto mb-4" />
            <h2 className="product-display !text-[34px]">Let’s work through it.</h2>
            <p className="text-sm text-slate-500 mb-4">
              Not sure where to start? Try one of these:
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTED_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => setInput(p)}
                  className="min-h-11 text-xs font-medium bg-violet-50 hover:bg-violet-100 text-violet-700 rounded-full px-3.5 py-2 transition-colors"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[92%] sm:max-w-[80%] rounded-2xl px-4 py-3 text-sm ${
                m.role === 'user'
                  ? 'bg-nk-accent text-white'
                  : 'bg-white border border-slate-200 text-slate-800'
              }`}
            >
              {m.role === 'assistant' && m.source === 'fallback' && (
                <p className="text-xs text-amber-600 font-semibold mb-1">
                  Basic search (AI unavailable)
                </p>
              )}
              {m.role === 'assistant' && m.source === 'general' && (
                <p className="text-xs text-slate-400 font-semibold mb-1">
                  From general knowledge, not your notes
                </p>
              )}
              {m.role === 'assistant' ? (
                <ChatMarkdown>{m.content}</ChatMarkdown>
              ) : (
                <p className="break-words leading-relaxed">
                  <MathText>{m.content}</MathText>
                </p>
              )}
            </div>
          </div>
        ))}
        {sending && <p className="text-sm text-slate-400 px-2">Thinking…</p>}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3 mb-3"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSend} className="mt-4 flex items-end gap-2 rounded-2xl bg-white">
        <textarea
          rows={1}
          maxLength={2000}
          onKeyDown={submitOnEnter}
          aria-label="Ask a question about your course"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about your course material…"
          disabled={sending}
          className="input-base max-h-40 flex-1 resize-none [field-sizing:content]"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Send message"
          className="btn-primary flex-shrink-0"
        >
          <Icon name="arrow" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  )
}
