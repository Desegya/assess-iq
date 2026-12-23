import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { onSignedOut, publicPost, session } from './api'
import { PRIVACY_NOTICE_VERSION } from './config'
import type { Tokens, User } from './session'
import { clearCache } from './use-load'

type Signed = Tokens & { user: User & { role?: string } }
interface Auth {
  /** Undefined while the saved session is being read. */
  user: User | null | undefined
  signIn: (email: string, password: string) => Promise<void>
  signUp: (name: string, email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}
const AuthContext = createContext<Auth | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined)

  useEffect(() => {
    onSignedOut(() => {
      clearCache()
      setUser(null)
    })
    session.restore().then(setUser, () => setUser(null))
  }, [])

  const value = useMemo<Auth>(() => {
    async function begin(reply: Signed) {
      if (reply.user.role && reply.user.role !== 'STUDENT')
        throw new Error('This is a lecturer account. The NightKlass app is for student accounts.')
      clearCache()
      await session.start(reply.user, reply)
      setUser(reply.user)
    }
    return {
      user,
      // "app" asks for a session long enough to survive weeks without internet
      signIn: async (email, password) =>
        begin(
          await publicPost<Signed>('/auth/login', { email: email.trim(), password, client: 'app' }),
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
        await session.end()
        clearCache()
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
