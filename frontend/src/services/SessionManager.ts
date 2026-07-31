/**
 * SessionManager — multi-role session bookkeeping.
 *
 * Tracks sessions for Alice, Bob, Eve, and Observer. Each session carries its
 * own ID, role, callsign, permissions, and join timestamp.
 *
 * The session manager is transport-agnostic — it does not know about WebSockets,
 * HTTP, or React. It is a pure data structure that the `ServiceProvider` exposes
 * via the service registry.
 */

import type { Permission, Role } from '@/types'
import { makeBaseEvent, type ServiceEventListener, type SessionCreatedEvent } from './events'

/* -------------------------------------------------------------------------- */
/*  Types                                                                     */
/* -------------------------------------------------------------------------- */

export interface SessionInfo {
  /** Unique ID for this session. */
  sessionId: string
  /** The QKD role this session was created for. */
  role: Role
  /** Human-readable operator identifier. */
  callsign: string
  /** Epoch ms when the session was created. */
  joinedAt: number
  /** Permissions granted to this session. */
  permissions: Permission[]
}

/* -------------------------------------------------------------------------- */
/*  UUID helper                                                               */
/* -------------------------------------------------------------------------- */

function uuid(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

/* -------------------------------------------------------------------------- */
/*  Implementation                                                            */
/* -------------------------------------------------------------------------- */

export class SessionManager {
  private sessions = new Map<string, SessionInfo>()
  private listeners = new Set<ServiceEventListener>()

  /* --- Event subscription ------------------------------------------------- */

  /** Register a listener that is called whenever a session event fires. */
  onEvent(listener: ServiceEventListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private notify(event: SessionCreatedEvent): void {
    for (const listener of this.listeners) {
      listener(event)
    }
  }

  /* --- Session CRUD ------------------------------------------------------- */

  /**
   * Create a new session for the given role.
   *
   * Emits a `session_created` service event.
   */
  createSession(role: Role, callsign: string, permissions: Permission[]): SessionInfo {
    const sessionId = uuid()
    const info: SessionInfo = {
      sessionId,
      role,
      callsign,
      joinedAt: Date.now(),
      permissions,
    }
    this.sessions.set(sessionId, info)

    this.notify({
      ...makeBaseEvent(sessionId),
      type: 'session_created',
      role,
      params: { callsign, permissions },
    })

    return info
  }

  /** Retrieve a session by its unique ID. */
  getSession(sessionId: string): SessionInfo | undefined {
    return this.sessions.get(sessionId)
  }

  /**
   * Retrieve the first session matching the given role.
   *
   * In a typical QKD simulation there is at most one session per role, so this
   * is a convenience method that avoids iterating from the caller side.
   */
  getSessionByRole(role: Role): SessionInfo | undefined {
    for (const session of this.sessions.values()) {
      if (session.role === role) return session
    }
    return undefined
  }

  /** Remove a session by its unique ID. Returns `true` if the session existed. */
  removeSession(sessionId: string): boolean {
    return this.sessions.delete(sessionId)
  }

  /** List all active sessions. */
  listSessions(): SessionInfo[] {
    return [...this.sessions.values()]
  }

  /** Remove all sessions. */
  clear(): void {
    this.sessions.clear()
  }

  /** Number of active sessions. */
  get size(): number {
    return this.sessions.size
  }
}
