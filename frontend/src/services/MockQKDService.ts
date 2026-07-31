/**
 * MockQKDService — deterministic, in-memory QKD service.
 *
 * Returns plausible fixture data for every endpoint so the entire application
 * can boot and operate without a backend. Useful for offline development,
 * UI iteration, and automated testing.
 */

import type {
  AttackKey,
  AttackProfile,
  DecryptResponse,
  Experiment,
  ExperimentDetail,
  LoginResponse,
  Photon,
  Role,
  SessionUser,
  SimulationEvent,
  SimulationParams,
  SimulationResponse,
  SimulationSummary,
  Stats,
  ThreatLevel,
} from '@/types'
import type { ExperimentFilter, IQKDService } from './IQKDService'

/* -------------------------------------------------------------------------- */
/*  Role-based fixtures                                                       */
/* -------------------------------------------------------------------------- */

const ROLE_PROFILES: Record<
  Role,
  {
    display_name: string
    clearance: string
    permissions: SessionUser['permissions']
  }
> = {
  alice: {
    display_name: 'Alice — Sender',
    clearance: 'QSC-1',
    permissions: [
      'simulate',
      'compose',
      'transmit',
      'reconcile',
      'attack',
      'configure',
      'read',
      'report',
    ],
  },
  bob: {
    display_name: 'Bob — Receiver',
    clearance: 'QSC-1',
    permissions: ['measure', 'reconcile', 'decrypt', 'read', 'report'],
  },
  eve: {
    display_name: 'Eve — Attacker',
    clearance: 'QSC-2',
    permissions: ['intercept', 'attack', 'read', 'report'],
  },
  observer: {
    display_name: 'Observer — Viewer',
    clearance: 'QSC-3',
    permissions: ['read', 'report'],
  },
}

const ATTACK_PROFILES: AttackProfile[] = [
  {
    key: 'none',
    label: 'No Attack',
    summary: 'Baseline — only fibre and detector noise.',
    expected_qber: 0.02,
    expected_info: 0,
    breaks_authentication: false,
    stealth: 'N/A',
  },
  {
    key: 'intercept_resend',
    label: 'Intercept-Resend',
    summary: 'Eve measures every photon and resends.',
    expected_qber: 0.25,
    expected_info: 0.5,
    breaks_authentication: false,
    stealth: 'none',
  },
  {
    key: 'fractional_intercept',
    label: 'Fractional Intercept',
    summary: 'Eve taps a fraction of the pulse train.',
    expected_qber: 0.1,
    expected_info: 0.2,
    breaks_authentication: false,
    stealth: 'moderate',
  },
  {
    key: 'beam_splitting',
    label: 'Beam Splitting',
    summary: 'Eve siphons extra photons from multi-photon pulses.',
    expected_qber: 0.02,
    expected_info: 0.15,
    breaks_authentication: false,
    stealth: 'high',
  },
  {
    key: 'mitm',
    label: 'Man-in-the-Middle',
    summary: 'Eve terminates and impersonates both endpoints.',
    expected_qber: 0.02,
    expected_info: 1.0,
    breaks_authentication: true,
    stealth: 'total',
  },
]

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

function generatePhotons(count: number, attack: AttackKey, noise: number): Photon[] {
  const photons: Photon[] = []
  for (let i = 0; i < count; i++) {
    const aliceBit = Math.random() > 0.5 ? 1 : 0
    const aliceBasis = Math.random() > 0.5 ? 1 : 0
    const bobBasis = Math.random() > 0.5 ? 1 : 0
    const basisMatch = aliceBasis === bobBasis
    const eveIntercepted = attack !== 'none' && Math.random() < 0.4
    const eveBasis = eveIntercepted ? (Math.random() > 0.5 ? 1 : 0) : null
    const eveBit = eveIntercepted ? (Math.random() > 0.5 ? 1 : 0) : null
    const lost = Math.random() < 0.02
    const bobBit = lost
      ? null
      : basisMatch
        ? eveIntercepted && eveBasis !== aliceBasis && Math.random() < 0.5
          ? 1 - aliceBit
          : aliceBit
        : Math.random() > 0.5
          ? 1
          : 0
    const error = basisMatch && !lost && bobBit !== aliceBit
    const states = ['|0⟩', '|1⟩', '|+⟩', '|−⟩'] as const
    const state = states[aliceBasis * 2 + aliceBit]!

    photons.push({
      index: i,
      alice_bit: aliceBit,
      alice_basis: aliceBasis,
      state,
      bob_basis: bobBasis,
      bob_bit: bobBit,
      eve_intercepted: eveIntercepted,
      eve_basis: eveBasis,
      eve_bit: eveBit,
      eve_passive: attack === 'beam_splitting' && eveIntercepted,
      lost,
      basis_match: basisMatch,
      sifted: basisMatch && !lost,
      error,
      sampled: basisMatch && !lost && Math.random() < 0.25,
    })
  }
  // Apply noise
  for (const p of photons) {
    if (p.sifted && !p.error && Math.random() < noise) {
      p.error = true
    }
  }
  return photons
}

function buildSummary(
  sessionId: string,
  params: SimulationParams,
  photons: Photon[],
): SimulationSummary {
  const sifted = photons.filter((p) => p.sifted)
  const sampled = photons.filter((p) => p.sampled)
  const errors = sampled.filter((p) => p.error).length
  const qber = sampled.length > 0 ? errors / sampled.length : 0
  const lost = photons.filter((p) => p.lost).length
  const intercepted = photons.filter((p) => p.eve_intercepted).length
  const secureKeyLength = Math.max(0, sifted.length - sampled.length)
  const keyRate = photons.length > 0 ? secureKeyLength / photons.length : 0
  const isAborted = qber > params.qber_threshold
  const threatLevel: ThreatLevel =
    qber > params.qber_threshold
      ? 'critical'
      : qber > params.qber_threshold * 0.7
        ? 'elevated'
        : qber > params.qber_threshold * 0.4
          ? 'guarded'
          : 'nominal'

  return {
    session_id: sessionId,
    seed: params.seed ?? Math.floor(Math.random() * 1_000_000),
    photon_count: photons.length,
    sifted_length: sifted.length,
    sample_size: sampled.length,
    qber,
    true_qber: qber,
    qber_threshold: params.qber_threshold,
    secure_key_length: isAborted ? 0 : secureKeyLength,
    secure_key_rate: isAborted ? 0 : keyRate,
    eve_information: params.attack === 'none' ? 0 : 0.15,
    leak_fraction: 0.1,
    authenticated: params.attack !== 'mitm',
    authentication_tag: 'mock-hmac-sha256',
    channel_integrity: isAborted ? 0 : 1 - qber,
    threat_level: threatLevel,
    attack: params.attack,
    attack_label:
      ATTACK_PROFILES.find((a) => a.key === params.attack)?.label ?? 'No Attack',
    attack_strength: params.attack_strength,
    channel_noise: params.channel_noise,
    aborted: isAborted ? 'QBER exceeds threshold' : null,
    secure: !isAborted && params.attack !== 'mitm',
    basis_match_rate: sifted.length / Math.max(1, photons.length - lost),
    photons_lost: lost,
    photons_intercepted: intercepted,
  }
}

function buildEvents(sessionId: string, photons: Photon[]): SimulationEvent[] {
  const events: SimulationEvent[] = []
  let seq = 0
  for (const p of photons) {
    events.push({
      seq: seq++,
      type: 'photon_sent',
      session_id: sessionId,
      payload: { index: p.index, state: p.state },
    })
  }
  return events
}

/* -------------------------------------------------------------------------- */
/*  Mock experiments store                                                    */
/* -------------------------------------------------------------------------- */

const MOCK_EXPERIMENTS: Experiment[] = []

/* -------------------------------------------------------------------------- */
/*  Implementation                                                            */
/* -------------------------------------------------------------------------- */

export class MockQKDService implements IQKDService {
  private currentUser: SessionUser | null = null
  private currentToken: string | null = null
  private sessions = new Map<string, SimulationResponse>()

  async login(role: Role, callsign: string): Promise<LoginResponse> {
    const profile = ROLE_PROFILES[role]
    this.currentUser = {
      role,
      callsign,
      display_name: profile.display_name,
      clearance: profile.clearance,
      permissions: profile.permissions,
    }
    this.currentToken = `mock-token-${uuid().slice(0, 8)}`
    return {
      ...this.currentUser,
      token: this.currentToken,
      expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    }
  }

  async me(): Promise<SessionUser> {
    if (!this.currentUser) {
      throw new Error('Not authenticated')
    }
    return this.currentUser
  }

  async getAttacks(): Promise<AttackProfile[]> {
    return ATTACK_PROFILES
  }

  async runSimulation(params: SimulationParams): Promise<SimulationResponse> {
    const sessionId = uuid()
    const photons = generatePhotons(
      params.photon_count,
      params.attack,
      params.channel_noise,
    )
    const summary = buildSummary(sessionId, params, photons)
    const events = buildEvents(sessionId, photons)

    const response: SimulationResponse = {
      session_id: sessionId,
      params: params as unknown as Record<string, unknown>,
      summary,
      photons,
      events,
      encrypted: summary.secure
        ? {
            ciphertext: 'mock-cipher-' + sessionId.slice(0, 8),
            nonce: 'mock-nonce',
            tag: 'mock-tag',
            hex_preview: 'a1b2c3d4e5f6...',
            length: 256,
            algorithm: 'OTP',
          }
        : null,
      key_preview: summary.secure
        ? Array.from({ length: 16 }, () => Math.random() > 0.5 ? '1' : '0').join('')
        : '',
    }

    this.sessions.set(sessionId, response)
    return response
  }

  async getSession(sessionId: string): Promise<SimulationResponse> {
    const session = this.sessions.get(sessionId)
    if (!session) {
      throw new Error(`Session ${sessionId} not found`)
    }
    return session
  }

  async decrypt(sessionId: string): Promise<DecryptResponse> {
    const session = this.sessions.get(sessionId)
    if (!session) {
      return {
        allowed: false,
        plaintext: null,
        reason: 'Session not found',
        qber: 0,
        qber_threshold: 0.11,
        authenticated: false,
        threat_level: 'critical',
      }
    }
    return {
      allowed: session.summary.secure,
      plaintext: session.summary.secure ? 'Mock decrypted message' : null,
      reason: session.summary.secure ? null : 'Channel was compromised',
      qber: session.summary.qber,
      qber_threshold: session.summary.qber_threshold,
      authenticated: session.summary.authenticated,
      threat_level: session.summary.threat_level,
    }
  }

  async listExperiments(filter?: ExperimentFilter): Promise<Experiment[]> {
    let result = [...MOCK_EXPERIMENTS]
    if (filter?.attack) {
      result = result.filter((e) => e.attack === filter.attack)
    }
    if (filter?.secure !== undefined) {
      result = result.filter((e) => e.secure === filter.secure)
    }
    if (filter?.limit) {
      result = result.slice(0, filter.limit)
    }
    return result
  }

  async getExperiment(sessionId: string): Promise<ExperimentDetail> {
    const session = this.sessions.get(sessionId)
    if (!session) {
      throw new Error(`Experiment ${sessionId} not found`)
    }
    return {
      id: 1,
      session_id: sessionId,
      created_at: new Date().toISOString(),
      operator: this.currentUser?.callsign ?? 'unknown',
      photon_count: session.summary.photon_count,
      attack: session.summary.attack,
      attack_strength: session.summary.attack_strength,
      channel_noise: session.summary.channel_noise,
      qber: session.summary.qber,
      true_qber: session.summary.true_qber,
      qber_threshold: session.summary.qber_threshold,
      sifted_length: session.summary.sifted_length,
      secure_key_length: session.summary.secure_key_length,
      secure_key_rate: session.summary.secure_key_rate,
      eve_information: session.summary.eve_information,
      channel_integrity: session.summary.channel_integrity,
      threat_level: session.summary.threat_level,
      authenticated: session.summary.authenticated,
      secure: session.summary.secure,
      aborted_reason: session.summary.aborted,
      message_length: 0,
      message_delivered: session.summary.secure,
      summary: session.summary,
      photons: session.photons,
      events: session.events,
    }
  }

  async deleteExperiment(_sessionId: string): Promise<void> {
    /* no-op in mock */
  }

  async getStats(): Promise<Stats> {
    return {
      total_experiments: MOCK_EXPERIMENTS.length,
      secure_sessions: MOCK_EXPERIMENTS.filter((e) => e.secure).length,
      compromised_sessions: MOCK_EXPERIMENTS.filter((e) => !e.secure).length,
      average_qber: 0.05,
      average_key_rate: 0.38,
      total_key_bits: 4096,
      attack_breakdown: [
        {
          attack: 'none' as AttackKey,
          count: 1,
          average_qber: 0.02,
          average_key_rate: 0.45,
          secure_count: 1,
        },
      ],
      qber_series: [],
    }
  }

  async downloadReport(_sessionId: string, _format: 'pdf' | 'csv'): Promise<void> {
    // In mock mode, create a simple text blob download.
    const blob = new Blob(['Mock report data'], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `mock-report-${_sessionId}.${_format}`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  async health(): Promise<{ status: string; version: string }> {
    return { status: 'ok', version: 'mock-1.0.0' }
  }

  /* --- Research Engines (mock stubs — offline mode has no analysis backend) */

  async fullAnalysis(
    sessionId?: string,
  ): Promise<import('@/types').FullAnalysisResult> {
    return {
      session_id: sessionId,
      optimization: {
        security_score: 92,
        threat_level: 'nominal',
        risk_category: 'low',
        recommended_action: 'accept',
        privacy_amplification_strength: 0.5,
        final_key_length_recommendation: 128,
        score_breakdown: { qber: 92, integrity: 95 },
        reasoning: ['Mock mode: no real analysis engine is running.'],
        session_accepted: true,
        warning_level: 'none',
      },
      classification: {
        label: 'none',
        confidence: 0.99,
        description: 'Mock mode: no attack classifier is running.',
        affected_metrics: [],
        reasoning: [],
        all_scores: { none: 0.99 },
        session_id: sessionId ?? null,
      },
      advisor: {
        security_score: 92,
        threat_summary: 'Mock mode — connect the real backend for live analysis.',
        attack_confidence: { none: 0.99 },
        session_recommendation: 'ACCEPT',
        recommendation_detail: 'Mock mode: nothing to recommend against.',
        reasoning_steps: [],
        historical_context: {},
        anomaly_flags: [],
      },
    }
  }

  async runBenchmark(photonCounts?: number[]): Promise<import('@/types').BenchmarkSuite> {
    const counts = photonCounts ?? [64, 128, 256]
    const now = new Date().toISOString()
    return {
      photon_counts: counts,
      total_duration_s: 0,
      started_at: now,
      completed_at: now,
      aggregates: counts.map((photon_count) => ({
        photon_count,
        runs: 0,
        avg_execution_time_ms: 0,
        avg_key_rate: 0,
        avg_qber: 0,
        avg_memory_peak_kb: 0,
        avg_secure_key_bits: 0,
        throughput_bits_per_ms: 0,
      })),
      results: [],
    }
  }

  async getResearchDashboard(): Promise<import('@/types').ResearchDashboardData> {
    return {
      total_experiments: MOCK_EXPERIMENTS.length,
      generated_at: new Date().toISOString(),
      qber_vs_noise: [],
      qber_vs_attack: [],
      key_vs_pa: [],
      performance_trend: [],
      attack_frequency: [],
      photon_loss_trend: [],
      security_score_trend: [],
    }
  }

  async getNoiseModels(): Promise<import('@/types').NoiseModelDescriptor[]> {
    return [
      {
        name: 'depolarizing',
        label: 'Depolarizing',
        description: 'Mock mode: uniform random-error channel noise.',
        param_label: 'Error probability',
        typical_range: [0, 0.2],
      },
    ]
  }

  async simulateNoise(
    sessionId: string,
    model: string,
    probability: number,
  ): Promise<import('@/types').NoiseSimulationResult> {
    return {
      session_id: sessionId,
      model,
      probability,
      original_photon_count: 0,
      photons_after_loss: 0,
      additional_errors: 0,
      original_qber: 0,
      new_qber: 0,
      qber_delta: 0,
      key_rate_delta: 0,
      description: 'Mock mode: no real noise simulation was run.',
      security_score_impact: 'none',
    }
  }
}
