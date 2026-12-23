import { useCallback, useRef, useState } from 'react'
import { useFocusEffect } from 'expo-router'
import { api, messageOf } from './api'
import { box } from './offline'

// Shows the last answer at once while a fresh one loads. Cleared when the student signs out.
const cache = new Map<string, unknown>()
export const clearCache = () => cache.clear()

/** Loads on every visit to the screen, so work done elsewhere shows up. */
export function useLoad<T>(path: string | null) {
  const [state, setState] = useState<{
    path: string | null
    data: T | null
    error: string | null
    loaded: boolean
  }>(() => ({
    path,
    data: path ? (((cache.get(path) ?? box?.answer(path)) as T) ?? null) : null,
    error: null,
    loaded: !!path && cache.has(path),
  }))
  const [refreshing, setRefreshing] = useState(false)
  const latest = useRef(0)

  const load = useCallback(async () => {
    if (!path) return
    const turn = ++latest.current
    try {
      const data = await api.get<T>(path)
      if (turn !== latest.current) return
      cache.set(path, data)
      setState({ path, data, error: null, loaded: true })
    } catch (error) {
      if (turn !== latest.current) return
      setState({
        path,
        data: (cache.get(path) as T) ?? null,
        error: messageOf(error),
        loaded: cache.has(path),
      })
    }
  }, [path])

  useFocusEffect(
    useCallback(() => {
      void load()
      return () => void latest.current++
    }, [load]),
  )

  const refresh = useCallback(async () => {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }, [load])

  const setData = useCallback(
    (data: T) => {
      latest.current++
      if (path) cache.set(path, data)
      setState({ path, data, error: null, loaded: true })
    },
    [path],
  )
  const current = state.path === path
  return {
    /** True once there is an answer, even when that answer is null. */
    loaded: current && state.loaded,
    data: current ? state.data : null,
    error: current ? state.error : null,
    reload: load,
    refresh,
    refreshing,
    setData,
  }
}
