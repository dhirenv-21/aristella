import { runtime } from './config'
import type { ConnectionState, WsMessage } from '@/types'

type MessageHandler = (message: WsMessage) => void
type StateHandler = (state: ConnectionState) => void

interface Options {
  onMessage: MessageHandler
  onState: StateHandler
}

/**
 * Resilient WebSocket wrapper.
 *
 * Reconnects with exponential backoff and jitter, replays nothing (the server
 * is the source of truth), and heartbeats so a silently dropped connection is
 * noticed rather than appearing healthy forever.
 */
export class SimulationSocket {
  private socket: WebSocket | null = null
  private token = ''
  private attempts = 0
  private closedByUs = false
  private reconnectTimer: number | null = null
  private heartbeatTimer: number | null = null
  private lastPong = 0

  private readonly options: Options

  constructor(options: Options) {
    this.options = options
  }

  get state(): ConnectionState {
    if (!this.socket) return this.closedByUs ? 'closed' : 'connecting'
    switch (this.socket.readyState) {
      case WebSocket.OPEN:
        return 'open'
      case WebSocket.CONNECTING:
        return this.attempts > 0 ? 'reconnecting' : 'connecting'
      default:
        return this.closedByUs ? 'closed' : 'reconnecting'
    }
  }

  connect(token: string): void {
    this.token = token
    this.closedByUs = false
    this.open()
  }

  private open(): void {
    this.clearReconnect()

    // Never leave a previous socket dangling. Under StrictMode's double-mount —
    // or any rapid reconnect — overwriting `this.socket` without closing the old
    // one leaves two live connections, and every broadcast is then ingested
    // twice.
    if (this.socket) {
      const stale = this.socket
      stale.onopen = null
      stale.onmessage = null
      stale.onerror = null
      stale.onclose = null
      try {
        stale.close()
      } catch {
        /* already closing */
      }
      this.socket = null
    }

    const base = runtime.settings.wsBaseUrl.replace(/\/$/, '')
    const url = `${base}/ws/simulation?token=${encodeURIComponent(this.token)}`

    this.options.onState(this.attempts > 0 ? 'reconnecting' : 'connecting')

    let socket: WebSocket
    try {
      socket = new WebSocket(url)
    } catch {
      this.scheduleReconnect()
      return
    }
    this.socket = socket

    socket.onopen = () => {
      this.attempts = 0
      this.lastPong = Date.now()
      this.options.onState('open')
      this.startHeartbeat()
    }

    socket.onmessage = (event: MessageEvent<string>) => {
      try {
        const message = JSON.parse(event.data) as WsMessage
        if (message.type === 'pong') {
          this.lastPong = Date.now()
          // Forwarded (not swallowed) so the store can measure round-trip time
          // from the timestamp we sent — the server echoes it back verbatim.
          this.options.onMessage(message)
          return
        }
        this.options.onMessage(message)
      } catch {
        /* a malformed frame must not take down the console */
      }
    }

    socket.onerror = () => {
      /* the close handler drives recovery */
    }

    socket.onclose = () => {
      this.stopHeartbeat()
      this.socket = null
      if (this.closedByUs) {
        this.options.onState('closed')
        return
      }
      this.options.onState('reconnecting')
      this.scheduleReconnect()
    }
  }

  private scheduleReconnect(): void {
    this.clearReconnect()
    this.attempts += 1
    // 0.6s, 1.2s, 2.4s … capped at 20s, with jitter so many tabs don't
    // stampede a backend that just came back up.
    const backoff = Math.min(20_000, 600 * 2 ** Math.min(this.attempts - 1, 5))
    const delay = backoff + Math.random() * 400
    this.reconnectTimer = window.setTimeout(() => this.open(), delay)
  }

  private clearReconnect(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat()
    this.heartbeatTimer = window.setInterval(() => {
      if (this.socket?.readyState !== WebSocket.OPEN) return
      // No pong for two intervals means the link is dead but the socket has
      // not noticed; force a cycle.
      if (Date.now() - this.lastPong > 45_000) {
        this.socket.close()
        return
      }
      this.send({ action: 'ping', t: Date.now() })
    }, 20_000)
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
  }

  send(payload: Record<string, unknown>): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false
    this.socket.send(JSON.stringify(payload))
    return true
  }

  /** Force an immediate reconnect attempt — wired to the "Retry" affordance. */
  retryNow(): void {
    this.attempts = 0
    this.closedByUs = false
    if (this.socket) this.socket.close()
    else this.open()
  }

  close(): void {
    this.closedByUs = true
    this.clearReconnect()
    this.stopHeartbeat()
    this.socket?.close()
    this.socket = null
  }
}
