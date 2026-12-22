import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api } from './api'
import type { Reference, User } from './types'

interface SessionValue {
  user: User | null
  reference: Reference | null
  ready: boolean
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}

const SessionContext = createContext<SessionValue | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [reference, setReference] = useState<Reference | null>(null)
  const [ready, setReady] = useState(false)

  const refresh = useCallback(async () => {
    const session = await api.get<{ user: User | null }>('/api/auth/session')
    if (session.user && !session.user.mustChangePassword) setReference(await api.get<Reference>('/api/reference'))
    setUser(session.user)
  }, [])

  useEffect(() => {
    refresh().catch(() => undefined).finally(() => setReady(true))
    const ended = () => setUser(null)
    window.addEventListener('session-ended', ended)
    return () => window.removeEventListener('session-ended', ended)
  }, [refresh])

  const signOut = useCallback(async () => {
    await api.post('/api/auth/logout')
    setUser(null)
    setReference(null)
    await refresh() // Obtains a fresh CSRF cookie for the next sign-in.
  }, [refresh])

  return <SessionContext value={{ user, reference, ready, refresh, signOut }}>{children}</SessionContext>
}

export function useSession() {
  const value = useContext(SessionContext)
  if (!value) throw new Error('SessionProvider is missing')
  return value
}

/** For screens rendered only after sign-in. */
export function useSignedIn() {
  const { user, reference, ...rest } = useSession()
  if (!user || !reference) throw new Error('Not signed in')
  return { user, reference, ...rest }
}
