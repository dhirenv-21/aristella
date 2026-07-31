/**
 * MockSocket — timer-driven WebSocket mock.
 *
 * Implements `ISocket` without any network connection. When `send()` receives a
 * `start` action, it kicks off a timer loop that emits realistic BB84 events
 * into `onMessage` at configurable intervals. Pause / resume / stop commands
 * control the timer.
 *
 * This is the core enabler for fully offline frontend development.
 */

import type { AttackKey, ConnectionState, WsEventType } from '@/types'
import type { ISocket, SocketMessageHandler, SocketStateHandler } from './ISocket'

/* -------------------------------------------------------------------------- */
/*  Constants                                                                 */
/* -------------------------------------------------------------------------- */

/** Base interval (ms) between photon events during a mock run. */
const BASE_INTERVAL = 60

/* -------------------------------------------------------------------------- */
/*  Implementation                                                            */
/* -------------------------------------------------------------------------- */

export class MockSocket implements ISocket {
  onMessage: SocketMessageHandler | null = null
  onState: SocketStateHandler | null = null

  private _state: ConnectionState = 'closed'
  private timer: ReturnType<typeof setInterval> | null = null
  private paused = false
  private speed = 1
  private seq = 0

  // Run state
  private photonCount = 0
  private currentIndex = 0
  private attack: AttackKey = 'none'
  private attackStrength = 0
  private noise = 0.02
  private threshold = 0.11
  private sessionId = ''

  /* --- ISocket public surface --------------------------------------------- */

  get state(): ConnectionState {
    return this._state
  }

  connect(_token: string): void {
    this._state = 'open'
    this.onState?.('open')

    // Emit a connection_ready event after a brief delay so listeners can attach.
    setTimeout(() => {
      this.emit('connection_ready', { stations: [] })
    }, 50)
  }

  close(): void {
    this.stopTimer()
    this._state = 'closed'
    this.onState?.('closed')
  }

  send(payload: Record<string, unknown>): boolean {
    if (this._state !== 'open') return false

    const action = payload['action'] as string | undefined
    switch (action) {
      case 'start':
        this.handleStart(payload['params'] as Record<string, unknown> | undefined)
        return true
      case 'pause':
        this.handlePause()
        return true
      case 'resume':
        this.handleResume()
        return true
      case 'stop':
        this.handleStop()
        return true
      case 'speed':
        this.speed = (payload['value'] as number) ?? 1
        return true
      case 'ping': {
        // Echo the client's own timestamp back, exactly like the real backend
        // does, so the round trip is a real measurement of this call rather
        // than a fabricated number — a small delay stands in for the network
        // hop a mock has none of.
        const sentAt = payload['t']
        setTimeout(() => this.emit('pong', { t: sentAt }), 8 + Math.random() * 27)
        return true
      }
      default:
        return true
    }
  }

  retryNow(): void {
    if (this._state === 'closed') {
      this.connect('')
    }
  }

  /* --- Run lifecycle ------------------------------------------------------ */

  private handleStart(params?: Record<string, unknown>): void {
    this.stopTimer()
    this.seq = 0
    this.currentIndex = 0
    this.paused = false

    this.photonCount = (params?.['photon_count'] as number) ?? 256
    this.attack = (params?.['attack'] as AttackKey) ?? 'none'
    this.attackStrength = (params?.['attack_strength'] as number) ?? 0
    this.noise = (params?.['channel_noise'] as number) ?? 0.02
    this.threshold = (params?.['qber_threshold'] as number) ?? 0.11
    this.sessionId = crypto.randomUUID?.() ?? `mock-${Date.now()}`

    // Emit run_started
    this.emit('run_started', {
      session_id: this.sessionId,
      total_events: this.photonCount * 4,
      operator: 'alice',
      params,
    })

    // Emit attack/simulation_started
    if (this.attack !== 'none') {
      this.emit('attack_started', {
        strategy: this.attack,
        label: this.attack.replace(/_/g, ' '),
        strength: this.attackStrength,
        summary: 'Mock attack engaged',
        qber_threshold: this.threshold,
      })
    } else {
      this.emit('simulation_started', {
        strategy: 'none',
        label: 'No Attack',
        strength: 0,
        qber_threshold: this.threshold,
      })
    }

    // Start the photon loop
    this.timer = setInterval(() => this.tick(), BASE_INTERVAL)
  }

  private handlePause(): void {
    this.paused = true
    this.emit('run_paused', {})
  }

  private handleResume(): void {
    this.paused = false
    this.emit('run_resumed', {})
  }

  private handleStop(): void {
    this.stopTimer()
    this.emit('run_aborted', {})
  }

  /* --- Photon emission loop ----------------------------------------------- */

  private tick(): void {
    if (this.paused) return
    if (this.currentIndex >= this.photonCount) {
      this.finishRun()
      return
    }

    const batchSize = Math.min(
      Math.max(1, Math.floor(this.speed)),
      this.photonCount - this.currentIndex,
    )

    for (let i = 0; i < batchSize; i++) {
      this.emitPhotonLifecycle(this.currentIndex)
      this.currentIndex++
    }

    // Periodic QBER update
    if (this.currentIndex % 16 === 0 || this.currentIndex >= this.photonCount) {
      this.emitQberUpdate()
    }
  }

  private emitPhotonLifecycle(index: number): void {
    const aliceBit = Math.random() > 0.5 ? 1 : 0
    const aliceBasis = Math.random() > 0.5 ? 1 : 0
    const states = ['|0⟩', '|1⟩', '|+⟩', '|−⟩'] as const
    const state = states[aliceBasis * 2 + aliceBit]!

    // photon_created
    this.emit('photon_created', { index })

    // photon_sent
    this.emit('photon_sent', { index, state, bit: aliceBit, basis: aliceBasis })

    // Possible interception
    const intercepted = this.attack !== 'none' && Math.random() < this.attackStrength * 0.6
    if (intercepted) {
      this.emit('photon_intercepted', {
        index,
        passive: this.attack === 'beam_splitting',
      })
    }

    // photon_measured
    const bobBasis = Math.random() > 0.5 ? 1 : 0
    const lost = Math.random() < 0.02
    const bobBit = lost
      ? null
      : bobBasis === aliceBasis
        ? intercepted && Math.random() < 0.25
          ? 1 - aliceBit
          : aliceBit
        : Math.random() > 0.5
          ? 1
          : 0

    this.emit('photon_measured', {
      index,
      bob_basis: bobBasis,
      bob_bit: bobBit,
      lost,
    })

    // Basis comparison
    if (bobBasis === aliceBasis) {
      const error = !lost && bobBit !== aliceBit
      this.emit('basis_matched', { index, error, lost })
    } else {
      this.emit('basis_mismatch', { index })
    }
  }

  private emitQberUpdate(): void {
    // Simulate a running QBER estimate
    const baseQber = this.attack === 'intercept_resend' ? 0.25 : this.noise
    const qber = baseQber + (Math.random() - 0.5) * 0.02
    const clampedQber = Math.max(0, Math.min(0.5, qber))
    const isFinal = this.currentIndex >= this.photonCount

    this.emit('qber_updated', {
      qber: clampedQber,
      threshold: this.threshold,
      sifted: Math.floor(this.currentIndex * 0.5),
      sample_size: Math.floor(this.currentIndex * 0.125),
      errors: Math.floor(this.currentIndex * 0.125 * clampedQber),
      final: isFinal,
    })
  }

  private finishRun(): void {
    this.stopTimer()

    // secure_key_updated
    const sifted = Math.floor(this.photonCount * 0.48)
    const sampled = Math.floor(sifted * 0.25)
    const keyLength = sifted - sampled
    const qber = this.attack === 'intercept_resend' ? 0.25 : this.noise

    this.emit('secure_key_updated', {
      length: qber > this.threshold ? 0 : keyLength,
      rate: qber > this.threshold ? 0 : keyLength / this.photonCount,
      preview: Array.from({ length: 16 }, () => (Math.random() > 0.5 ? '1' : '0')).join(''),
      eve_information: this.attack === 'none' ? 0 : 0.15,
      leak_fraction: 0.1,
      aborted: qber > this.threshold ? 'QBER exceeds threshold' : null,
    })

    // authentication
    if (this.attack === 'mitm') {
      this.emit('authentication_failed', {
        reason: 'HMAC mismatch — endpoint identity forged',
      })
    } else {
      this.emit('authentication_verified', {
        tag: 'mock-hmac-sha256',
        method: 'Wegman-Carter HMAC',
      })
    }

    // simulation_completed
    const secure = qber <= this.threshold && this.attack !== 'mitm'
    this.emit('simulation_completed', {
      session_id: this.sessionId,
      photon_count: this.photonCount,
      qber,
      qber_threshold: this.threshold,
      secure_key_length: secure ? keyLength : 0,
      secure_key_rate: secure ? keyLength / this.photonCount : 0,
      threat_level: secure ? 'nominal' : 'critical',
      secure,
      channel_integrity: secure ? 1 - qber : 0,
      attack: this.attack,
      attack_label: this.attack.replace(/_/g, ' '),
    })

    // run_finished
    this.emit('run_finished', {
      summary: {
        session_id: this.sessionId,
        secure,
        threat_level: secure ? 'nominal' : 'critical',
      },
      encrypted: secure
        ? {
            ciphertext: 'mock-cipher',
            nonce: 'mock-nonce',
            tag: 'mock-tag',
            hex_preview: 'a1b2c3...',
            length: 256,
            algorithm: 'OTP',
          }
        : null,
    })
  }

  /* --- Helpers ------------------------------------------------------------ */

  private emit(type: WsEventType | 'pong', payload: Record<string, unknown>): void {
    this.onMessage?.({ type: type as WsEventType, payload: { ...payload, seq: this.seq++ } })
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
  }
}
