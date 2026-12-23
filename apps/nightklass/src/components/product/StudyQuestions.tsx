'use client'

import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { useApi } from '@/hooks/use-api'
import { submitOnEnter } from '@/lib/submit-on-enter'
import { MathText } from './MathText'
import { ChatMarkdown } from './ChatMarkdown'
import { QuestionHistory } from './QuestionHistory'

type AnswerSource = 'ai' | 'lesson' | 'general' | 'fallback'
interface Message {
  role: 'user' | 'assistant'
  content: string
  source?: AnswerSource
  questionId?: string | null
}
const SOURCE_LABEL: Record<AnswerSource, string> = {
  ai: 'With approved course notes',
  lesson: 'Explaining the current lesson',
  general: 'General AI explanation',
  fallback: 'Basic text search — AI unavailable',
}

export function StudyQuestions({
  courseId,
  topicId,
  lessonId,
  documentId,
  contextRef,
  defaultPassage,
  embedded = false,
}: {
  courseId: string
  topicId?: string
  lessonId?: string
  documentId?: string | null
  contextRef: RefObject<HTMLElement | null>
  defaultPassage?: string | null
  embedded?: boolean
}) {
  const api = useApi()
  const titleId = useId()
  const panelId = useId()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [quote, setQuote] = useState('')
  const [sending, setSending] = useState(false)
  const [pending, setPending] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [keyboardLayout, setKeyboardLayout] = useState<{ bottom: number; height: number } | null>(
    null,
  )
  const launcher = useRef<HTMLButtonElement>(null)
  const question = useRef<HTMLTextAreaElement>(null)
  const panel = useRef<HTMLElement>(null)
  const conversation = useRef<HTMLDivElement>(null)
  const errorRef = useRef<HTMLParagraphElement>(null)
  const selection = useRef('')
  const quoteRange = useRef<Range | null>(null)
  const length = Array.from(input.trim()).length

  function captureSelection() {
    const selected = window.getSelection()
    const root = contextRef.current
    const inside =
      selected?.rangeCount &&
      selected.anchorNode &&
      selected.focusNode &&
      root?.contains(selected.anchorNode) &&
      root.contains(selected.focusNode) &&
      !panel.current?.contains(selected.anchorNode)
    selection.current = inside ? Array.from(selected.toString().trim()).slice(0, 2000).join('') : ''
    if (selection.current) quoteRange.current = selected!.getRangeAt(0).cloneRange()
  }
  function removeQuote() {
    quoteRange.current = null
    setQuote('')
    question.current?.focus({ preventScroll: true })
  }
  function show() {
    if (!sending) {
      if (selection.current) setQuote(selection.current)
      else if (!messages.length && !quote)
        setQuote(
          Array.from(defaultPassage ?? '')
            .slice(0, 2000)
            .join(''),
        )
    }
    setOpen(true)
  }
  function close() {
    setOpen(false)
    requestAnimationFrame(() => launcher.current?.focus({ preventScroll: true }))
  }

  useEffect(() => {
    if (!open) return
    question.current?.focus({ preventScroll: true })
    function escape(event: KeyboardEvent) {
      const modal = document.querySelector('dialog[open]')
      if (modal && panel.current && !modal.contains(panel.current)) return
      if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) {
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
        requestAnimationFrame(() => launcher.current?.focus({ preventScroll: true }))
      }
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [open])
  // While the panel is open, highlighting another passage swaps it in.
  useEffect(() => {
    if (!open || sending) return
    function pick() {
      captureSelection()
      if (selection.current) setQuote(selection.current)
    }
    document.addEventListener('selectionchange', pick)
    return () => document.removeEventListener('selectionchange', pick)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sending])
  // Browsers drop the selection once the question box is focused, so paint the passage ourselves.
  // Without highlight support the passage above the question box still shows what is included.
  useEffect(() => {
    if (!open || !quote || !quoteRange.current || !('highlights' in CSS)) return
    CSS.highlights.set('study-quote', new Highlight(quoteRange.current))
    return () => {
      CSS.highlights.delete('study-quote')
    }
  }, [open, quote])
  useEffect(() => {
    if (open && (messages.length || sending) && conversation.current)
      conversation.current.scrollTop = conversation.current.scrollHeight
  }, [open, messages, sending])
  useEffect(() => {
    if (!open || !window.visualViewport) return
    const viewport = window.visualViewport
    function fitKeyboard() {
      const viewBottom = viewport.offsetTop + viewport.height
      const keyboardGap = Math.max(0, window.innerHeight - viewBottom)
      if (keyboardGap < 1 && viewport.height >= 500) {
        setKeyboardLayout(null)
        return
      }
      const bounds = embedded ? panel.current?.closest('dialog')?.getBoundingClientRect() : null
      const top = Math.max(bounds?.top ?? 0, viewport.offsetTop)
      const bottom = Math.min(bounds?.bottom ?? window.innerHeight, viewBottom)
      setKeyboardLayout({
        bottom: Math.max(0, (bounds?.bottom ?? window.innerHeight) - viewBottom) + 8,
        height: Math.max(160, Math.min(640, bottom - top - 16)),
      })
    }
    fitKeyboard()
    viewport.addEventListener('resize', fitKeyboard)
    viewport.addEventListener('scroll', fitKeyboard)
    return () => {
      viewport.removeEventListener('resize', fitKeyboard)
      viewport.removeEventListener('scroll', fitKeyboard)
    }
  }, [open, embedded])
  useEffect(() => {
    if (open && error) errorRef.current?.focus({ preventScroll: true })
  }, [open, error])

  async function send(event: React.FormEvent) {
    event.preventDefault()
    const message = input.trim()
    if (!message || length > 2000 || sending) return
    setSending(true)
    setPending(message)
    setError(null)
    try {
      const result = await api.post<{
        source: AnswerSource
        reply: string
        questionId?: string | null
      }>(`/study/courses/${encodeURIComponent(courseId)}/chat`, {
        message,
        topicId,
        lessonId,
        ...(documentId ? { documentId } : {}),
        ...(quote ? { selectedText: quote } : {}),
        history: messages
          .slice(-20)
          .map((item) => ({ role: item.role, content: item.content.slice(0, 4000) })),
      })
      setMessages((previous) => [
        ...previous,
        { role: 'user', content: message },
        {
          role: 'assistant',
          content: result.reply,
          source: result.source,
          questionId: result.questionId,
        },
      ])
      setInput('')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not answer your question. Your draft is kept; try again.',
      )
    } finally {
      setSending(false)
      setPending('')
    }
  }

  return (
    <>
      <button
        ref={launcher}
        type="button"
        data-study-ask-launcher={embedded ? undefined : ''}
        aria-expanded={open}
        aria-controls={panelId}
        onPointerDown={captureSelection}
        onClick={(event) => {
          if (event.detail === 0) captureSelection()
          show()
        }}
        className={
          embedded
            ? 'btn-secondary'
            : 'fixed bottom-[calc(92px+env(safe-area-inset-bottom))] right-4 z-30 rounded-full bg-violet-700 px-5 py-3 text-sm font-semibold text-white shadow-lg hover:bg-violet-800 lg:bottom-6'
        }
      >
        {embedded ? 'Ask about these notes' : 'Ask about this topic'}
      </button>
      {open && (
        <aside
          id={panelId}
          ref={panel}
          data-study-question-panel
          aria-labelledby={titleId}
          style={
            keyboardLayout
              ? { bottom: keyboardLayout.bottom, height: keyboardLayout.height }
              : undefined
          }
          className={`${embedded ? 'absolute bottom-3 right-3' : 'fixed bottom-[calc(92px+env(safe-area-inset-bottom))] right-3 lg:bottom-6'} z-40 flex h-[min(70dvh,640px)] w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-2xl border border-violet-200 bg-white shadow-2xl sm:w-[420px]`}
        >
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
            <h2 id={titleId} className="font-semibold text-slate-900">
              Ask while you study
            </h2>
            <button
              type="button"
              aria-label="Close study questions"
              onClick={close}
              className="flex h-11 w-11 items-center justify-center rounded-xl text-xl text-slate-600 hover:bg-slate-100"
            >
              ×
            </button>
          </header>
          <div
            ref={conversation}
            role="log"
            aria-label="Study conversation"
            aria-live="polite"
            aria-relevant="additions"
            className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 text-sm"
          >
            {messages.length === 0 && (
              <p className="text-slate-500">
                Ask about a confusing idea, request a simpler explanation, or work through an
                example. Highlight any passage in the text, before or after opening this panel, to
                ask about it.
              </p>
            )}
            <QuestionHistory
              courseId={courseId}
              topicId={topicId}
              excludeIds={messages.flatMap((message) => message.questionId ?? [])}
              open={messages.length === 0}
            />
            {messages.map((message, index) => (
              <div
                key={index}
                className={`rounded-xl p-3 ${message.role === 'user' ? 'bg-violet-50 text-violet-950' : 'border border-slate-200 text-slate-800'}`}
              >
                <p className="mb-1 text-xs font-semibold text-slate-500">
                  {message.role === 'user' ? 'You' : SOURCE_LABEL[message.source ?? 'general']}
                </p>
                {message.role === 'user' ? (
                  <MathText>{message.content}</MathText>
                ) : (
                  <ChatMarkdown>{message.content}</ChatMarkdown>
                )}
              </div>
            ))}
            {sending && (
              <>
                <div className="rounded-xl bg-violet-50 p-3">
                  <MathText>{pending}</MathText>
                </div>
                <p role="status" className="text-slate-500">
                  Thinking…
                </p>
              </>
            )}
          </div>
          <form onSubmit={send} className="shrink-0 space-y-2 border-t border-slate-200 p-4">
            {quote && (
              <div
                role="group"
                aria-label="Passage you are asking about"
                className="flex items-start gap-2 rounded-xl border-l-4 border-violet-400 bg-violet-50 py-1 pl-3 text-xs text-violet-900"
              >
                <div className="min-w-0 flex-1 py-1.5">
                  <p className="font-semibold">Asking about</p>
                  <p className="mt-0.5 line-clamp-2">{quote}</p>
                </div>
                <button
                  type="button"
                  disabled={sending}
                  onClick={removeQuote}
                  aria-label="Remove passage"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg hover:bg-violet-100"
                >
                  ×
                </button>
              </div>
            )}
            <label className="block text-sm font-medium text-slate-700">
              Your question
              <textarea
                ref={question}
                value={input}
                disabled={sending}
                rows={2}
                onChange={(event) => {
                  setInput(event.target.value)
                  setError(null)
                }}
                onKeyDown={submitOnEnter}
                enterKeyHint="enter"
                aria-describedby={`${panelId}-limit`}
                aria-invalid={length > 2000}
                className="input-base mt-1 resize-none"
                placeholder="What does this mean?"
              />
            </label>
            <div className="flex items-center justify-between gap-2">
              <p
                id={`${panelId}-limit`}
                className={`text-xs ${length > 2000 ? 'text-red-700' : 'text-slate-500'}`}
              >
                {length > 1500 ? (
                  <>
                    {length.toLocaleString()} / 2,000 characters
                    {length > 2000 ? ' — shorten your question' : ''}
                  </>
                ) : (
                  <span className="hidden [@media(pointer:fine)]:inline">
                    Shift + Enter for a new line
                  </span>
                )}
              </p>
              <button
                type="submit"
                disabled={sending || length === 0 || length > 2000}
                className="btn-primary"
              >
                {sending ? 'Sending…' : 'Ask'}
              </button>
            </div>
            {error && (
              <p ref={errorRef} tabIndex={-1} role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
          </form>
        </aside>
      )}
    </>
  )
}
