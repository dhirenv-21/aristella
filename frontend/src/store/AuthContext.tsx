import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { api, tokenStore } from '@/lib/api'
import { useServices } from '@/services'
import { sessionBus } from './sessionBus'
import { simulationStore } from './simulationStore'
import type {
  CommsSession,
  LoginResponse,
  Permission,
  Role,
  SessionMode,
  SessionUser,
} from '@/types'

interface AuthValue {
  user: SessionUser | null
  token: string | null
  loading: boolean
  /** The session this window has taken a seat in, if any. */
  session: CommsSession | null
  /** Open a new bench and take the first seat. */
  createSession: (
    role: Role,
    displayName: string,
    mode: SessionMode,
  ) => Promise<SessionUser>
  /** Take a named seat at an existing bench. */
  joinSession: (
    sessionId: string,
    role: Role,
    displayName: string,
    takeover?: boolean,
  ) => Promise<SessionUser>
  /** Role-only sign-in with no session — used by the automatic-mode console. */
  signIn: (role: Role, callsign: string) => Promise<SessionUser>
  signOut: () => void
  can: (permission: Permission) => boolean
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const { qkd } = useServices()
  const [user, setUser] = useState<SessionUser | null>(null)
  const [token, setToken] = useState<string | null>(() => tokenStore.get())
  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<CommsSession | null>(null)

  // Readable from `signOut` without making it depend on the current session.
  const sessionRef = useRef<string | null>(null)
  sessionRef.current = session?.session_id ?? user?.session_id ?? null

  // Restore a session on reload: the token is only trusted after the backend
  // has re-validated it.
  useEffect(() => {
    let cancelled = false
    const stored = tokenStore.get()
    if (!stored) {
      setLoading(false)
      return
    }
    qkd
      .me()
      .then((me) => {
        if (cancelled) return
        setUser(me)
        setToken(stored)
        // The token remembers which bench this window sits at; the roster does
        // not survive a reload, so fetch it back.
        if (me.session_id) {
          api.session
            .read(me.session_id)
            .then((found) => {
              if (!cancelled) setSession(found)
            })
            .catch(() => {
              /* the session has been evicted — the console still works */
            })
        }
      })
      .catch(() => {
        if (!cancelled) {
          tokenStore.clear()
          setToken(null)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [qkd])

  /** Common tail for every way of arriving: store the token, adopt the user. */
  const adopt = useCallback((result: LoginResponse): SessionUser => {
    tokenStore.set(result.token)
    setToken(result.token)
    const next: SessionUser = {
      role: result.role,
      callsign: result.callsign,
      display_name: result.display_name,
      clearance: result.clearance,
      permissions: result.permissions,
      session_id: result.session_id ?? null,
    }
    setUser(next)
    return next
  }, [])

  const signIn = useCallback(
    async (role: Role, callsign: string) => adopt(await qkd.login(role, callsign)),
    [adopt, qkd],
  )

  const createSession = useCallback(
    async (role: Role, displayName: string, mode: SessionMode) => {
      const result = await api.session.create(role, displayName, mode)
      setSession(result.session)
      return adopt(result)
    },
    [adopt],
  )

  const joinSession = useCallback(
    async (sessionId: string, role: Role, displayName: string, takeover = false) => {
      const result = await api.session.join(sessionId, role, displayName, takeover)
      setSession(result.session)
      return adopt(result)
    },
    [adopt],
  )

  const signOut = useCallback(() => {
    // Give up the seat so somebody else can take it, but never block signing
    // out on the network — a backend that has already gone away must not trap
    // the operator in a session they cannot leave.
    const current = sessionRef.current
    if (current) void api.session.leave(current).catch(() => {})
    tokenStore.clear()
    setToken(null)
    setUser(null)
    setSession(null)
    simulationStore.hardReset()
  }, [])

  // Keep the roster live: someone joining, leaving or reconnecting changes what
  // every other window should be showing about the bench.
  useEffect(
    () =>
      sessionBus.subscribe((incoming) => {
        setSession((current) =>
          // Ignore chatter from a bench this window is not sitting at.
          !current || current.session_id === incoming.session_id ? incoming : current,
        )
      }),
    [],
  )

  const can = useCallback(
    (permission: Permission) => user?.permissions.includes(permission) ?? false,
    [user],
  )

  const value = useMemo<AuthValue>(
    () => ({
      user,
      token,
      loading,
      session,
      createSession,
      joinSession,
      signIn,
      signOut,
      can,
    }),
    [user, token, loading, session, createSession, joinSession, signIn, signOut, can],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>')
  return context
}

