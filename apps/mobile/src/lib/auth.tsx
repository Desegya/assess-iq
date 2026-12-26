import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AppState } from 'react-native'
import { addNetworkStateListener } from 'expo-network'
import { onRecorded, onSignedOut, publicPost, sendWork, session } from './api'
import { PRIVACY_NOTICE_VERSION } from './config'
import { refreshOld } from './download'
import { listening } from './listening'
import { box, closeBox, openBox } from './offline'
import { planReminders, refreshReminders } from './reminders'
import type { Tokens, User } from './session'
import type { SocialProof } from './social'
import { clearCache } from './use-load'

type Signed = Tokens & { user: User & { role?: string } }
interface Auth {
  /** Undefined while the saved session is being read. */
  user: User | null | undefined
  signIn: (email: string, password: string) => Promise<void>
  /** Google or Apple. Throws an ApiError with a `code` when the server needs more first. */
  signInSocial: (
    proof: SocialProof,
    extra?: { agreed?: boolean; password?: string },
  ) => Promise<void>
  signUp: (name: string, email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}
const AuthContext = createContext<Auth | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined)

  useEffect(() => {
    onSignedOut(() => {
      listening.stop() // first, while its place can still be saved
      clearCache()
      // The session ended by itself, so unsent work stays for when they sign in again
      closeBox(false)
      void planReminders()
      setUser(null)
    })
    session.restore().then(
      (saved) => {
        if (saved) openBox(saved.id)
        setUser(saved)
      },
      () => setUser(null),
    )
  }, [])

  const id = user?.id
  useEffect(() => {
    if (!id) return
    const catchUp = () =>
      void sendWork()
        .then(refreshOld)
        .then(() => refreshReminders())
    catchUp()
    onRecorded(() => void planReminders())
    const opened = AppState.addEventListener('change', (now) => now === 'active' && catchUp())
    const network = addNetworkStateListener((now) => now.isInternetReachable && catchUp())
    // Some phones never announce that a dead connection has come back
    const waiting = setInterval(() => box?.queue.length && void sendWork(), 30_000)
    return () => {
      clearInterval(waiting)
      opened.remove()
      network.remove()
    }
  }, [id])

  const value = useMemo<Auth>(() => {
    async function begin(reply: Signed) {
      if (reply.user.role && reply.user.role !== 'STUDENT')
        throw new Error('This is a lecturer account. The NightKlass app is for student accounts.')
      clearCache()
      await session.start(reply.user, reply)
      openBox(reply.user.id)
      setUser(reply.user)
    }
    return {
      user,
      // "app" asks for a session long enough to survive weeks without internet
      signIn: async (email, password) =>
        begin(
          await publicPost<Signed>('/auth/login', { email: email.trim(), password, client: 'app' }),
        ),
      signInSocial: async (proof, { agreed, password } = {}) =>
        begin(
          await publicPost<Signed>('/auth/social', {
            ...proof,
            client: 'app',
            ...(agreed && { privacyNoticeVersion: PRIVACY_NOTICE_VERSION }),
            ...(password && { password }),
          }),
        ),
      signUp: async (name, email, password) =>
        begin(
          await publicPost<Signed>('/auth/register-student', {
            name: name.trim(),
            email: email.trim(),
            password,
            client: 'app',
            app: 'nightklass',
            privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
          }),
        ),
      signOut: async () => {
        listening.stop()
        await session.end()
        clearCache()
        closeBox(true)
        void planReminders()
        setUser(null)
      },
    }
  }, [user])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('AuthProvider is missing')
  return value
}
