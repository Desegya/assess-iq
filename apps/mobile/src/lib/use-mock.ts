import { useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { needAi } from './ai-permission'
import { api, messageOf } from './api'
import { fillPicks } from './mock'
import { MockAutosave, type SaveBody, type SaveStatus } from './mock-autosave'
import { jotter, useOffline } from './offline'
import { ApiError } from './session'
import type { MockAttempt } from './types'

/** A weak signal can swallow a request whole. Give up and let the autosave try again. */
function soon<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ApiError('No connection.', 0)), 15_000)
  })
  return Promise.race([work, late])
    .catch((error: unknown) => {
      // The autosave reads the wait under the website's name for it
      throw error instanceof ApiError
        ? Object.assign(error, { retryAfterSeconds: error.retryAfter ?? undefined })
        : error
    })
    .finally(() => clearTimeout(timer))
}

/**
 * One timed mock. The server owns the clock and the marking; this keeps answers flowing to it and
 * safe on the phone until they arrive.
 */
export function useMock(id: string) {
  const path = `/exam-preparation/mocks/${id}`
  const saver = useRef<MockAutosave | null>(null)
  const alive = useRef(true)
  const [attempt, setAttempt] = useState<MockAttempt | null>(null)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [flags, setFlags] = useState<string[]>([])
  const [picked, setPicked] = useState<string[]>([])
  const [endsAt, setEndsAt] = useState(0)
  const [status, setStatus] = useState<SaveStatus | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { offline } = useOffline()

  function install(value: MockAttempt) {
    if (!alive.current) return
    saver.current?.dispose()
    saver.current = null
    setAttempt(value)
    // In this phone's own time, so a wrong phone clock changes nothing
    setEndsAt(Date.parse(value.expiresAt) - Date.parse(value.serverTime) + Date.now())
    if (value.status !== 'IN_PROGRESS') {
      setAnswers(value.answers)
      setFlags(value.flags)
      setPicked(value.selectedQuestions)
      return setStatus(null)
    }
    const own = new MockAutosave({
      attemptId: value.id,
      initial: value,
      storage: jotter,
      transport: {
        save: (body: SaveBody) => soon(api.patch<{ version: number }>(`${path}/answers`, body)),
        reload: () => soon(api.get<MockAttempt>(path)),
      },
      onStatus: setStatus,
      onMerged: (state) => {
        setAnswers(state.answers)
        setFlags(state.flags)
        setPicked(state.selected)
      },
      onEnded: (server, unsaved) => {
        install(server as MockAttempt)
        if (unsaved) setError(lost(unsaved))
      },
    })
    saver.current = own
    // Includes anything kept on this phone that never reached the server
    setAnswers(own.answers)
    setFlags(own.currentFlags)
    setPicked(own.currentSelected)
    setStatus(null)
    void own.flush()
  }

  async function load() {
    setError('')
    try {
      const value = await api.get<MockAttempt>(path)
      // A paper begun on the website may not have been asked about here. AI marks written answers
      if (
        value.status === 'IN_PROGRESS' &&
        value.questions.some((q) => /SHORT_ANSWER|THEORY/.test(q.questionType ?? ''))
      )
        await needAi()
      install(value)
    } catch (err) {
      if (alive.current) setError(messageOf(err))
    }
  }

  useEffect(() => {
    alive.current = true
    void load()
    return () => {
      alive.current = false
      const own = saver.current
      void own?.flush().finally(() => own.dispose())
    }
    // Only when a different mock is opened
  }, [id])

  // Leaving the app may be the last chance to save
  useEffect(() => {
    const watch = AppState.addEventListener('change', (next) => {
      if (next !== 'active') void saver.current?.flush()
    })
    return () => watch.remove()
  }, [])
  useEffect(() => {
    if (!offline) void saver.current?.flush()
  }, [offline])

  const marking = attempt?.status === 'SUBMITTED'
  useEffect(() => {
    if (!marking) return
    const timer = setInterval(() => {
      api.get<MockAttempt>(path).then(install, () => undefined)
    }, 5000)
    return () => clearInterval(timer)
  }, [marking, path])

  /** Called when the clock reaches zero. Resolves false when the server could not be reached. */
  async function timeUp() {
    const saved = await saver.current?.flush().catch(() => false)
    try {
      const value = await soon(api.get<MockAttempt>(path))
      if (value.status === 'IN_PROGRESS') return false
      const unsaved = saver.current?.unsavedCount() ?? 0
      install(value)
      setError(!saved && unsaved ? lost(unsaved) : '')
      return true
    } catch {
      if (alive.current)
        setError('Time is up. Connect to the internet to see your result; saved answers are safe.')
      return false
    }
  }

  /** Resolves to how many changes are still unsaved, or null when the mock was handed in. */
  async function submit(anyway = false): Promise<number | null> {
    if (!attempt || busy) return null
    setBusy(true)
    setError('')
    try {
      const all = fillPicks(attempt, answers, picked)
      if (all.length !== picked.length) pick(all)
      const saved = (await saver.current?.flush()) ?? true
      const unsaved = saver.current?.unsavedCount() ?? 0
      if (!saved && unsaved && !anyway) return unsaved
      install(await soon(api.post<MockAttempt>(`${path}/submit`)))
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
    return null
  }

  function pick(next: string[]) {
    setPicked(next)
    saver.current?.setSelected(next)
  }
  return {
    attempt,
    answers,
    flags,
    picked,
    endsAt,
    status,
    error,
    busy,
    load,
    timeUp,
    submit,
    pick,
    answer(questionId: string, value: string) {
      setAnswers((all) => ({ ...all, [questionId]: value }))
      saver.current?.setAnswer(questionId, value)
    },
    flag(questionId: string) {
      const next = flags.includes(questionId)
        ? flags.filter((f) => f !== questionId)
        : [...flags, questionId]
      setFlags(next)
      saver.current?.setFlags(next)
    },
  }
}

const lost = (n: number) =>
  `Time ran out before ${n} ${n === 1 ? 'change' : 'changes'} could be saved. Only saved answers were marked.`
