import type {
  AttackKey,
  ConnectionState,
  EncryptedPayload,
  SimulationSummary,
  ThreatLevel,
  WsMessage,
} from '@/types'

/* ---------------------------------------------------------------------------
 * A photon currently crossing the fibre. Kept OUTSIDE React state and mutated
 * in place: the canvas renderer reads this array directly in its own rAF loop,
 * so a 2048-photon burst costs zero React renders.
 * ------------------------------------------------------------------------- */
export interface FlightPhoton {
  index: number
  bit: number
  basis: number
  state: string
  /** 0 at Alice, 1 at Bob. */
  t: number
  speed: number
  intercepted: boolean
  passive: boolean
  lost: boolean
  measured: boolean
  matched: boolean | null
  error: boolean
  bobBasis: number | null
  bobBit: number | null
  /** Set when the particle passes Eve so the flash only fires once. */
  flashed: boolean
  born: number
}

export interface LogEntry {
  id: number
  seq: number
  type: string
  level: 'info' | 'good' | 'warn' | 'bad' | 'quantum'
  message: string
  detail?: string
  at: number
}

export type RunStatus = 'idle' | 'running' | 'paused' | 'finished' | 'aborted'

export interface Counters {
  created: number
  sent: number
  intercepted: number
  measured: number
  matched: number
  mismatched: number
  sifted: number
  errors: number
  lost: number
}

export interface SimState {
  connection: ConnectionState
  stations: { role: string; callsign: string }[]
  /** Round-trip time of the last ping/pong heartbeat, in ms. Null until the first pong. */
  latencyMs: number | null

  status: RunStatus
  sessionId: string | null
  operator: string | null
  totalEvents: number
  /** The run's configured photon budget, from `run_started` — used to extrapolate live predictions before the run finishes. */
  photonCount: number
  cursor: number
  speed: number

  counters: Counters

  qber: number
  qberSeries: { i: number; qber: number; threshold: number }[]
  threshold: number

  keyLength: number
  keyRate: number
  keyPreview: string
  eveInfo: number
  leakFraction: number

  auth: { status: 'pending' | 'verified' | 'failed'; tag?: string; reason?: string }

  attack: {
    strategy: AttackKey
    label: string
    strength: number
    /** Eve is physically present in the channel (strategy !== 'none'). Drives the Eve visual node. */
    active: boolean
    /** QBER has exceeded the threshold — attack is detectable. Drives the warning banner. */
    detected: boolean
    intercepted: number
    bitsLearned: number
  }

  threat: ThreatLevel
  channelIntegrity: number

  summary: SimulationSummary | null
  encrypted: EncryptedPayload | null

  log: LogEntry[]
  /** Number of photons that have completed their crossing. */
  landedCount: number
  /** Bumped whenever a photon lands, so sparklines can cheaply poll. */
  tick: number
}

const initialCounters = (): Counters => ({
  created: 0,
  sent: 0,
  intercepted: 0,
  measured: 0,
  matched: 0,
  mismatched: 0,
  sifted: 0,
  errors: 0,
  lost: 0,
})

const initialState = (): SimState => ({
  connection: 'connecting',
  stations: [],
  latencyMs: null,
  status: 'idle',
  sessionId: null,
  operator: null,
  totalEvents: 0,
  photonCount: 0,
  cursor: 0,
  speed: 1,
  counters: initialCounters(),
  qber: 0,
  qberSeries: [],
  threshold: 0.11,
  keyLength: 0,
  keyRate: 0,
  keyPreview: '',
  eveInfo: 0,
  leakFraction: 0,
  auth: { status: 'pending' },
  attack: {
    strategy: 'none',
    label: 'No Attack',
    strength: 0,
    active: false,
    detected: false,
    intercepted: 0,
    bitsLearned: 0,
  },
  threat: 'nominal',
  channelIntegrity: 1,
  summary: null,
  encrypted: null,
  log: [],
  landedCount: 0,
  tick: 0,
})

const LOG_LIMIT = 220
const num = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback
const str = (v: unknown, fallback = ''): string =>
  typeof v === 'string' ? v : fallback
const bool = (v: unknown): boolean => v === true

let logId = 0

class SimulationStore {
  private state: SimState = initialState()
  private listeners = new Set<() => void>()
  private pending: Partial<SimState> | null = null
  private frame = 0
  private fallback: ReturnType<typeof setTimeout> | null = null

  /** Live particles, keyed for in-place patching as later events arrive. */
  readonly flight: FlightPhoton[] = []
  private flightIndex = new Map<number, FlightPhoton>()
  /** Photons that completed their crossing, for the replay timeline. */
  readonly landed: FlightPhoton[] = []
  /**
   * Every photon the backend reported, in transmission order.
   *
   * Holds the *same* objects as `flight`/`landed`, so in-place patches apply to
   * all three. Unlike `landed` it is filled from the event stream rather than by
   * the canvas retiring particles — analysis (basis comparison, protocol
   * stages) must not depend on whether anything is being rendered.
   */
  readonly records: FlightPhoton[] = []
  private recordIndex = new Map<number, FlightPhoton>()
  /** Highest run-event sequence number ingested; guards against replays. */
  private lastSeq = -1

  getState = (): SimState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /**
   * Coalesce every mutation inside one animation frame. Photon events arrive
   * in bursts of dozens; without this the console would re-render itself to a
   * standstill.
   */
  private patch(next: Partial<SimState>): void {
    this.pending = this.pending ? { ...this.pending, ...next } : next
    if (this.frame || this.fallback) return

    this.frame = requestAnimationFrame(() => this.commit())
    // A hidden or non-compositing tab never fires rAF. Without this timer the
    // console would silently stop advancing while backgrounded and only catch
    // up on refocus, which also strands the connection indicator.
    this.fallback = setTimeout(() => this.commit(), 250)
  }

  private commit(): void {
    if (this.frame) {
      cancelAnimationFrame(this.frame)
      this.frame = 0
    }
    if (this.fallback) {
      clearTimeout(this.fallback)
      this.fallback = null
    }
    if (this.pending) {
      this.state = { ...this.state, ...this.pending }
      this.pending = null
    }
    for (const listener of this.listeners) listener()
  }

  private flushNow(): void {
    this.commit()
  }

  private log(
    seq: number,
    type: string,
    level: LogEntry['level'],
    message: string,
    detail?: string,
  ): void {
    const entry: LogEntry = {
      id: ++logId,
      seq,
      type,
      level,
      message,
      at: Date.now(),
      ...(detail !== undefined ? { detail } : {}),
    }
    const base = this.pending?.log ?? this.state.log
    const log = base.length >= LOG_LIMIT ? [...base.slice(1), entry] : [...base, entry]
    this.patch({ log })
  }

  private counters(): Counters {
    return { ...(this.pending?.counters ?? this.state.counters) }
  }

  setConnection(connection: ConnectionState): void {
    this.patch({ connection })
  }

  resetRun(): void {
    this.flight.length = 0
    this.flightIndex.clear()
    this.landed.length = 0
    this.records.length = 0
    this.recordIndex.clear()
    this.lastSeq = -1
    this.patch({
      status: 'running',
      counters: initialCounters(),
      photonCount: 0,
      qber: 0,
      qberSeries: [],
      keyLength: 0,
      keyRate: 0,
      keyPreview: '',
      eveInfo: 0,
      leakFraction: 0,
      auth: { status: 'pending' },
      threat: 'nominal',
      channelIntegrity: 1,
      summary: null,
      encrypted: null,
      cursor: 0,
      log: [],
      landedCount: 0,
    })
  }

  /** Full reset, including the connection-scoped fields. Used on sign-out. */
  hardReset(): void {
    this.flight.length = 0
    this.flightIndex.clear()
    this.landed.length = 0
    this.records.length = 0
    this.recordIndex.clear()
    this.lastSeq = -1
    this.state = initialState()
    this.pending = null
    this.flushNow()
  }

  /* --- particle lifecycle ------------------------------------------------- */

  private spawn(index: number, bit: number, basis: number, state: string): void {
    const photon: FlightPhoton = {
      index,
      bit,
      basis,
      state,
      t: 0,
      // Slight speed variance keeps the stream from looking like a metronome.
      speed: 0.34 + Math.random() * 0.12,
      intercepted: false,
      passive: false,
      lost: false,
      measured: false,
      matched: null,
      error: false,
      bobBasis: null,
      bobBit: null,
      flashed: false,
      born: performance.now(),
    }
    this.flight.push(photon)
    this.flightIndex.set(index, photon)
    this.records.push(photon)
    this.recordIndex.set(index, photon)

    // Hard cap protects the renderer if a huge run is played at 8x. Only the
    // render queue is trimmed — the record survives so later events for this
    // photon still land, and analysis keeps the full picture.
    if (this.flight.length > 420) this.flight.shift()

    if (this.records.length > 4096) {
      const dropped = this.records.shift()
      if (dropped) {
        this.recordIndex.delete(dropped.index)
        this.flightIndex.delete(dropped.index)
      }
    }
  }

  /** Called by the renderer once a particle reaches Bob. */
  retire(photon: FlightPhoton): void {
    const at = this.flight.indexOf(photon)
    if (at >= 0) this.flight.splice(at, 1)
    this.flightIndex.delete(photon.index)
    this.landed.push(photon)
    if (this.landed.length > 2200) this.landed.shift()
    // Called from the canvas loop, so this can fire many times per frame — the
    // patch coalescer collapses it to a single notification.
    this.patch({ landedCount: this.landed.length })
  }

  /* --- event ingestion ----------------------------------------------------- */

  ingest(message: WsMessage): void {
    const p = message.payload
    const seq = num(p['seq'], -1)

    // Run events carry a monotonic sequence number. Anything at or below the
    // high-water mark is a replay — from a duplicate socket, a reconnect, or a
    // re-delivered frame — and must not be counted twice, or every photon
    // lands in the record set once per connection.
    if (seq >= 0 && message.type !== 'run_started') {
      if (seq <= this.lastSeq) return
      this.lastSeq = seq
    }

    switch (message.type) {
      case 'connection_ready':
      case 'status': {
        this.patch({
          stations: (p['stations'] as SimState['stations']) ?? [],
          speed: num(p['speed'], 1),
        })
        break
      }

      case 'presence_updated': {
        this.patch({ stations: (p['stations'] as SimState['stations']) ?? [] })
        break
      }

      // The server (or the mock) echoes back the exact timestamp we sent with
      // the ping, so the round trip is measured, never estimated.
      case 'pong': {
        const sentAt = num(p['t'], -1)
        if (sentAt >= 0) this.patch({ latencyMs: Date.now() - sentAt })
        break
      }

      case 'run_started': {
        this.resetRun()
        const params = (p['params'] ?? {}) as Record<string, unknown>
        const runThreshold = num(params['qber_threshold'], 0.11)
        const runStrategy = (str(params['attack'], 'none') as AttackKey) || 'none'
        this.patch({
          sessionId: str(p['session_id']) || null,
          totalEvents: num(p['total_events']),
          photonCount: num(params['photon_count']),
          operator: str(p['operator'], 'alice'),
          threshold: runThreshold,
          attack: {
            strategy: runStrategy,
            label: 'No Attack',
            strength: num(params['attack_strength']),
            // active = Eve is physically in the channel (show Eve node visual)
            active: runStrategy !== 'none',
            // detected = QBER exceeded threshold (show warning banner) — starts false
            detected: false,
            intercepted: 0,
            bitsLearned: 0,
          },
        })
        this.log(
          seq,
          'run_started',
          'quantum',
          `Transmission opened — ${num(params['photon_count'])} photons queued`,
          `session ${str(p['session_id']).slice(0, 8)}`,
        )
        break
      }

      case 'simulation_started':
      case 'attack_started': {
        const strategy = str(p['strategy'], 'none') as AttackKey
        const newThreshold = num(p['qber_threshold'], this.state.threshold)
        const currentQber = this.pending?.qber ?? this.state.qber
        this.patch({
          attack: {
            strategy,
            label: str(p['label'], 'No Attack'),
            strength: num(p['strength']),
            // active = Eve is physically present → always true when a strategy is set
            active: strategy !== 'none',
            // detected = QBER already exceeds threshold at the moment attack starts
            detected: strategy !== 'none' && currentQber > newThreshold,
            intercepted: 0,
            bitsLearned: 0,
          },
          threshold: newThreshold,
        })
        if (strategy !== 'none') {
          this.log(
            seq,
            'attack_started',
            'bad',
            `Eve engaged — ${str(p['label'])} at ${(num(p['strength']) * 100).toFixed(0)}% strength`,
            str(p['summary']),
          )
        } else {
          this.log(seq, 'simulation_started', 'info', 'Channel clear — no adversary active')
        }
        break
      }

      case 'photon_created': {
        const c = this.counters()
        c.created += 1
        this.patch({ counters: c, cursor: seq })
        break
      }

      case 'photon_sent': {
        const index = num(p['index'], -1)
        const c = this.counters()
        c.sent += 1
        this.patch({ counters: c, cursor: seq })
        // The bit/basis came with photon_created one event earlier; the state
        // label on this event is enough to reconstruct both.
        const label = str(p['state'], '|0âŸ©')
        const basis = label === '|+âŸ©' || label === '|âˆ’âŸ©' ? 1 : 0
        const bit = label === '|1âŸ©' || label === '|âˆ’âŸ©' ? 1 : 0
        this.spawn(index, bit, basis, label)
        break
      }

      case 'photon_intercepted': {
        const index = num(p['index'], -1)
        const photon = this.recordIndex.get(index)
        if (photon) {
          photon.intercepted = true
          photon.passive = bool(p['passive'])
        }
        const c = this.counters()
        c.intercepted += 1
        const attack = { ...(this.pending?.attack ?? this.state.attack) }
        attack.intercepted += 1
        this.patch({ counters: c, attack, cursor: seq })
        break
      }

      case 'photon_measured': {
        const index = num(p['index'], -1)
        const photon = this.recordIndex.get(index)
        const lost = bool(p['lost'])
        if (photon) {
          photon.measured = true
          photon.lost = lost
          photon.bobBasis = p['bob_basis'] === null ? null : num(p['bob_basis'])
          photon.bobBit = p['bob_bit'] === null ? null : num(p['bob_bit'])
        }
        const c = this.counters()
        c.measured += 1
        if (lost) c.lost += 1
        this.patch({ counters: c, cursor: seq, tick: this.state.tick + 1 })
        break
      }

      case 'basis_matched': {
        const index = num(p['index'], -1)
        const error = bool(p['error'])
        const lost = bool(p['lost'])
        const photon = this.recordIndex.get(index)
        if (photon) {
          photon.matched = true
          photon.error = error
        }
        const c = this.counters()
        c.matched += 1
        if (!lost) {
          c.sifted += 1
          if (error) c.errors += 1
        }
        this.patch({ counters: c, cursor: seq })
        break
      }

      case 'basis_mismatch': {
        const photon = this.recordIndex.get(num(p['index'], -1))
        if (photon) photon.matched = false
        const c = this.counters()
        c.mismatched += 1
        this.patch({ counters: c, cursor: seq })
        break
      }

      case 'qber_updated': {
        const qber = num(p['qber'])
        const threshold = num(p['threshold'], this.state.threshold)
        const series = this.pending?.qberSeries ?? this.state.qberSeries
        const next = [
          ...series,
          { i: num(p['sifted'], series.length), qber, threshold },
        ]
        // Reactively update detected: show warning banner only when QBER > threshold
        const currentAttack = this.pending?.attack ?? this.state.attack
        const attackHasStrategy = currentAttack.strategy !== 'none'
        const qberExceedsThreshold = qber > threshold
        this.patch({
          qber,
          threshold,
          qberSeries: next.length > 160 ? next.slice(-160) : next,
          cursor: seq,
          attack: {
            ...currentAttack,
            // active stays true as long as a strategy is selected (Eve node visible)
            active: attackHasStrategy,
            // detected flips on/off with QBER crossing the threshold
            detected: attackHasStrategy && qberExceedsThreshold,
          },
        })
        if (bool(p['final'])) {
          const over = qber > threshold
          this.log(
            seq,
            'qber_updated',
            over ? 'bad' : 'good',
            `QBER estimate ${(qber * 100).toFixed(2)}% ${over ? 'exceeds' : 'within'} the ${(threshold * 100).toFixed(1)}% threshold`,
            `${num(p['errors'])} errors across ${num(p['sample_size'])} sacrificed bits`,
          )
        }
        break
      }

      case 'secure_key_updated': {
        const aborted = p['aborted']
        this.patch({
          keyLength: num(p['length']),
          keyRate: num(p['rate']),
          keyPreview: str(p['preview']),
          eveInfo: num(p['eve_information']),
          leakFraction: num(p['leak_fraction']),
          cursor: seq,
        })
        this.log(
          seq,
          'secure_key_updated',
          aborted ? 'bad' : 'good',
          aborted
            ? 'Privacy amplification aborted — no key produced'
            : `Secure key distilled — ${num(p['length'])} bits at ${(num(p['rate']) * 100).toFixed(1)}% of transmitted`,
          aborted
            ? String(aborted)
            : `Eve information bound ${(num(p['eve_information']) * 100).toFixed(1)}%`,
        )
        break
      }

      case 'attack_finished': {
        const attack = { ...(this.pending?.attack ?? this.state.attack) }
        attack.intercepted = num(p['intercepted'])
        attack.bitsLearned = num(p['bits_learned'])
        attack.active = false
        attack.detected = false
        this.patch({ attack, cursor: seq })
        this.log(
          seq,
          'attack_finished',
          'warn',
          `Eve disengaged — ${num(p['intercepted'])} photons touched`,
          `${num(p['bits_learned'])} key bits recovered by the adversary`,
        )
        break
      }

      case 'authentication_verified': {
        this.patch({
          auth: { status: 'verified', tag: str(p['tag']) },
          cursor: seq,
        })
        this.log(
          seq,
          'authentication_verified',
          'good',
          'Classical channel authenticated',
          str(p['method']),
        )
        break
      }

      case 'authentication_failed': {
        this.patch({
          auth: { status: 'failed', reason: str(p['reason']) },
          threat: 'critical',
          channelIntegrity: 0,
          cursor: seq,
        })
        this.log(
          seq,
          'authentication_failed',
          'bad',
          'AUTHENTICATION FAILED — endpoint identity could not be verified',
          str(p['reason']),
        )
        break
      }

      case 'simulation_completed': {
        const summary = p as unknown as SimulationSummary
        this.patch({
          summary,
          threat: summary.threat_level,
          channelIntegrity: num(p['channel_integrity']),
          qber: num(p['qber']),
          keyLength: num(p['secure_key_length']),
          keyRate: num(p['secure_key_rate']),
          cursor: seq,
        })
        this.log(
          seq,
          'simulation_completed',
          summary.secure ? 'good' : 'bad',
          summary.secure
            ? 'Session complete — channel secure, key accepted'
            : 'Session complete — channel compromised, key discarded',
          `threat level ${String(summary.threat_level).toUpperCase()}`,
        )
        break
      }

      case 'run_finished': {
        const summary = p['summary'] as SimulationSummary | undefined
        this.patch({
          status: 'finished',
          ...(summary ? { summary, threat: summary.threat_level } : {}),
          encrypted: (p['encrypted'] as EncryptedPayload | null) ?? null,
        })
        break
      }

      case 'run_paused':
        this.patch({ status: 'paused' })
        this.log(seq, 'run_paused', 'info', 'Playback paused')
        break

      case 'run_resumed':
        this.patch({ status: 'running' })
        this.log(seq, 'run_resumed', 'info', 'Playback resumed')
        break

      case 'run_speed_changed':
        this.patch({ speed: num(p['speed'], 1) })
        break

      case 'run_stopped':
      case 'run_aborted':
        this.patch({ status: 'aborted' })
        this.log(seq, 'run_aborted', 'warn', 'Transmission aborted by operator')
        break

      case 'command_rejected':
        this.log(
          seq,
          'command_rejected',
          'warn',
          'Command rejected',
          str(p['reason']),
        )
        break

      default:
        break
    }
  }
}

export const simulationStore = new SimulationStore()

