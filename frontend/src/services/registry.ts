/**
 * Service registry — constructs the active service set.
 *
 * Reads `VITE_USE_MOCK` from the environment to decide whether to return mock
 * or API-backed services. When the env var is absent or set to `'true'`, mock
 * services are used so the app works out-of-the-box without a backend.
 */

import type { IQKDService } from './IQKDService'
import type { ILabService } from './ILabService'
import type { ISocket, SocketMessageHandler, SocketStateHandler } from './ISocket'
import { MockQKDService } from './MockQKDService'
import { ApiQKDService } from './ApiQKDService'
import { ApiLabService } from './ApiLabService'
import { MockSocket } from './MockSocket'
import { SimulationSocket } from '@/lib/socket'
import { SessionManager } from './SessionManager'
import type { ConnectionState } from '@/types'

/* -------------------------------------------------------------------------- */
/*  Types                                                                     */
/* -------------------------------------------------------------------------- */

export interface ServiceRegistry {
  /** QKD service for auth, simulation, experiments, and reports. */
  qkd: IQKDService
  /** Stepwise BB84 for Laboratory Mode. */
  lab: ILabService
  /** WebSocket abstraction for real-time simulation events. */
  socket: ISocket
  /** Multi-role session bookkeeping. */
  sessions: SessionManager
}

/* -------------------------------------------------------------------------- */
/*  SimulationSocket → ISocket adapter                                        */
/* -------------------------------------------------------------------------- */

/**
 * Bridges the constructor-callback API of `SimulationSocket` to the assignable-
 * property API of `ISocket`. The underlying `SimulationSocket` receives its
 * callbacks at construction time via closures that forward to the mutable
 * `onMessage` / `onState` fields.
 */
class RealSocketAdapter implements ISocket {
  onMessage: SocketMessageHandler | null = null
  onState: SocketStateHandler | null = null

  private readonly inner: SimulationSocket

  constructor() {
    this.inner = new SimulationSocket({
      onMessage: (msg) => this.onMessage?.(msg),
      onState: (state) => this.onState?.(state),
    })
  }

  get state(): ConnectionState {
    return this.inner.state
  }

  connect(token: string): void {
    this.inner.connect(token)
  }

  close(): void {
    this.inner.close()
  }

  send(payload: Record<string, unknown>): boolean {
    return this.inner.send(payload)
  }

  retryNow(): void {
    this.inner.retryNow()
  }
}

/* -------------------------------------------------------------------------- */
/*  Environment check                                                         */
/* -------------------------------------------------------------------------- */

function shouldUseMock(): boolean {
  try {
    const envValue = import.meta.env['VITE_USE_MOCK'] as string | undefined
    // Default to mock when the variable is absent.
    if (envValue === undefined || envValue === '') return true
    return envValue === 'true' || envValue === '1'
  } catch {
    return true
  }
}

/* -------------------------------------------------------------------------- */
/*  Factory                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Build the service registry.
 *
 * Call this once at app startup and pass the result into `<ServiceProvider>`.
 */
export function createServices(): ServiceRegistry {
  const useMock = shouldUseMock()

  const qkd: IQKDService = useMock ? new MockQKDService() : new ApiQKDService()
  const socket: ISocket = useMock ? new MockSocket() : new RealSocketAdapter()
  const sessions = new SessionManager()

  // Laboratory Mode has no mock counterpart, deliberately. A mock would have to
  // reimplement BB84 in TypeScript to answer at all, and a second copy of the
  // protocol that nothing verifies is worse than no offline mode: it would be
  // free to be subtly wrong about the exact physics the laboratory exists to
  // teach. With `VITE_USE_MOCK=true` the lab reports the backend as unreachable,
  // which is the truth.
  const lab: ILabService = new ApiLabService()

  return { qkd, lab, socket, sessions }
}

