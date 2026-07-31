/**
 * ISocket — WebSocket abstraction.
 *
 * Mirrors the public surface of `SimulationSocket` from `lib/socket.ts` so that
 * the `SocketContext` can accept either a real WebSocket connection or a mock
 * implementation without knowing which one it has.
 *
 * Two implementations exist:
 *  - `SimulationSocket` (in `lib/socket.ts`) — the existing real WebSocket.
 *  - `MockSocket`       — timer-driven, no network, emits realistic events.
 */

import type { ConnectionState, WsMessage } from '@/types'

export type SocketMessageHandler = (message: WsMessage) => void
export type SocketStateHandler = (state: ConnectionState) => void

export interface ISocket {
  /** Current connection state. */
  readonly state: ConnectionState

  /** Called when a message arrives from the server / mock. */
  onMessage: SocketMessageHandler | null

  /** Called when the connection state changes. */
  onState: SocketStateHandler | null

  /** Open a connection using the given auth token. */
  connect(token: string): void

  /** Gracefully close the connection. */
  close(): void

  /**
   * Send a JSON-serialisable payload.
   * Returns `true` if the message was (or will be) delivered.
   */
  send(payload: Record<string, unknown>): boolean

  /** Force an immediate reconnect attempt. */
  retryNow(): void
}
