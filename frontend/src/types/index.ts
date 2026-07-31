/** Shared contracts. These mirror `backend/app/schemas.py` exactly. */

/**
 * The four participants BB84 actually has. There is deliberately no supervisor
 * role: a station that could perform both sides' steps would have nothing to
 * distribute a key *for*.
 */
export type Role = 'alice' | 'bob' | 'eve' | 'observer'

export type Permission =
  | 'simulate'
  | 'compose'
  | 'transmit'
  | 'measure'
  | 'reconcile'
  | 'intercept'
  | 'attack'
  | 'decrypt'
  | 'read'
  | 'report'
  | 'configure'

export interface SessionUser {
  role: Role
  callsign: string
  display_name: string
  clearance: string
  permissions: Permission[]
  /** Set once this window has taken a seat in a communication session. */
  session_id?: string | null
  ticket?: string | null
}

export interface LoginResponse extends SessionUser {
  token: string
  expires_at: string
}

/* --- Communication sessions ----------------------------------------------- */

export type SessionMode = 'learning' | 'laboratory' | 'automatic' | 'challenge'

export interface Participant {
  role: Role
  display_name: string
  /** Whether their console currently holds a live link. */
  connected: boolean
  joined_at: number
}

export interface CommsSession {
  session_id: string
  created_at: number
  mode: SessionMode
  participants: Participant[]
  /** Seats already claimed. Alice, Bob and Eve are one person each. */
  taken_roles: Role[]
  available_roles: Role[]
  lab_session_id: string | null
  run_session_id: string | null
  participant_count: number
}

export interface SessionJoinResponse extends LoginResponse {
  session: CommsSession
}

export type AttackKey = string

export interface AttackProfile {
  id?: string
  key: string
  aliases?: string[]
  label: string
  summary: string
  description?: string
  expected_qber: number
  expected_info: number
  breaks_authentication: boolean
  stealth: string
  tunable?: boolean
  needs_fraction?: boolean
  strength_label?: string
  tone?: 'nominal' | 'critical' | 'elevated' | 'quantum'
  quantum_supported?: boolean
  quantum?: boolean
}


export type ThreatLevel = 'nominal' | 'guarded' | 'elevated' | 'critical'

export interface Photon {
  index: number
  alice_bit: number
  alice_basis: number
  state: string
  bob_basis: number
  bob_bit: number | null
  eve_intercepted: boolean
  eve_basis: number | null
  eve_bit: number | null
  eve_passive: boolean
  lost: boolean
  basis_match: boolean
  sifted: boolean
  error: boolean
  sampled: boolean
}

export interface SimulationSummary {
  session_id: string
  seed: number
  photon_count: number
  sifted_length: number
  sample_size: number
  qber: number
  true_qber: number
  qber_threshold: number
  secure_key_length: number
  secure_key_rate: number
  eve_information: number
  leak_fraction: number
  authenticated: boolean
  authentication_tag: string
  channel_integrity: number
  threat_level: ThreatLevel
  attack: AttackKey
  attack_label: string
  attack_strength: number
  channel_noise: number
  aborted: string | null
  secure: boolean
  basis_match_rate: number
  photons_lost: number
  photons_intercepted: number
}

export interface EncryptedPayload {
  ciphertext?: string
  nonce?: string
  tag?: string
  hex_preview?: string
  length?: number
  algorithm?: string
  blocked?: boolean
  reason?: string
}

export interface SimulationParams {
  photon_count: number
  attack: AttackKey
  attack_strength: number
  channel_noise: number
  qber_threshold: number
  sample_fraction: number
  message?: string | null
  seed?: number | null
}

export interface SimulationEvent {
  seq: number
  type: string
  session_id: string
  payload: Record<string, unknown>
}

export interface SimulationResponse {
  session_id: string
  params: Record<string, unknown>
  summary: SimulationSummary
  photons: Photon[]
  events: SimulationEvent[]
  encrypted: EncryptedPayload | null
  key_preview: string
}

/** Present on `DecryptResponse` only when the Hybrid PQC fallback actually ran. */
export interface PqcFallbackDetails {
  plaintext?: string | null
  key_source?: string
  /** Human-readable summary, e.g. "ML-KEM-768 (FIPS 203, NIST security category 3, ~192-bit classical)". */
  security_level?: string
  kem_public_key_bytes?: number
  kem_ciphertext_bytes?: number
  shared_secret_bytes?: number
  [key: string]: unknown
}

export type KeySource = 'bb84' | 'hybrid_pqc_fallback' | (string & {})
export type QuantumChannelStatus = 'secure' | 'compromised' | (string & {})

export interface DecryptResponse {
  allowed: boolean
  plaintext: string | null
  reason: string | null
  qber: number
  qber_threshold: number
  authenticated: boolean
  threat_level: ThreatLevel
  /** Defaults to "bb84" on the backend when absent (pre-Hybrid-PQC servers). */
  key_source?: KeySource
  /** Defaults to "secure" on the backend when absent. */
  quantum_channel_status?: QuantumChannelStatus
  pqc_details?: PqcFallbackDetails | null
}

export interface Experiment {
  id: number
  session_id: string
  created_at: string
  operator: string
  photon_count: number
  attack: AttackKey
  attack_strength: number
  channel_noise: number
  qber: number
  true_qber: number
  qber_threshold: number
  sifted_length: number
  secure_key_length: number
  secure_key_rate: number
  eve_information: number
  channel_integrity: number
  threat_level: ThreatLevel
  authenticated: boolean
  secure: boolean
  aborted_reason: string | null
  message_length: number
  message_delivered: boolean
}

export interface ExperimentDetail extends Experiment {
  summary: SimulationSummary
  photons: Photon[]
  events: SimulationEvent[]
}

export interface Stats {
  total_experiments: number
  secure_sessions: number
  compromised_sessions: number
  average_qber: number
  average_key_rate: number
  total_key_bits: number
  attack_breakdown: {
    attack: AttackKey
    count: number
    average_qber: number
    average_key_rate: number
    secure_count: number
  }[]
  qber_series: {
    session_id: string
    timestamp: string
    qber: number
    threshold: number
    attack: AttackKey
    key_rate: number
    secure: boolean
  }[]
}

/* --- Laboratory Mode ------------------------------------------------------- */

/** The protocol's stages, in order. Mirrors `LabStage` in `quantum/lab.py`. */
export type LabStage =
  | 'created'
  | 'message_staged'
  | 'bits_ready'
  | 'bases_ready'
  | 'encoded'
  | 'in_flight'
  | 'received'
  | 'measured'
  | 'compared'
  | 'sampled'
  | 'key_ready'
  | 'encrypted'
  | 'delivered'
  | 'aborted'

export const LAB_STAGE_ORDER: LabStage[] = [
  'created',
  'message_staged',
  'bits_ready',
  'bases_ready',
  'encoded',
  'in_flight',
  'received',
  'measured',
  'compared',
  'sampled',
  'key_ready',
  'encrypted',
  'delivered',
]

/**
 * One photon as *this station* is allowed to see it.
 *
 * Every field is nullable because the backend redacts per role and per stage:
 * `null` means "you are not entitled to know this yet", which is a different
 * thing from a value being absent. Bob's view carries `alice_basis: null` until
 * reconciliation, and Eve's carries `alice_bit: null` essentially forever.
 */
export interface LabPhotonView {
  index: number
  alice_bit: number | null
  alice_basis: number | null
  state: string | null
  bob_bit: number | null
  bob_basis: number | null
  eve_intercepted: boolean | null
  eve_basis: number | null
  eve_bit: number | null
  eve_passive: boolean | null
  basis_match: boolean | null
  sifted: boolean | null
  sampled: boolean
  lost: boolean
  error: boolean | null
}

export interface LabParams {
  photon_count: number
  channel_noise: number
  qber_threshold: number
  sample_fraction: number
  attack: AttackKey
  attack_strength: number
  eve_manual: boolean
}

export interface LabDecryption {
  allowed: boolean
  plaintext: string | null
  reason: string | null
  qber: number
  qber_threshold: number
  authenticated: boolean
}

export interface LabView {
  session_id: string
  role: Role
  stage: LabStage
  stage_index: number
  stages: LabStage[]
  params: LabParams
  awaiting_eve: boolean
  /** Bob's answer to the incoming transmission; `null` until he is asked. */
  bob_accepted: boolean | null
  message: string | null
  message_staged: boolean
  photons: LabPhotonView[]
  sifted_indices: number[]
  sample_indices: number[]
  qber: number | null
  true_qber: number | null
  authenticated: boolean | null
  aborted: string | null
  key_preview: string
  key_length: number
  encrypted: EncryptedPayload | null
  decryption: LabDecryption | null
  summary: Record<string, unknown>
}

export interface LabEvent {
  seq: number
  type: string
  session_id: string
  stage: LabStage
  at: number
  payload: Record<string, unknown>
}

export interface LabStepResult {
  view: LabView
  events: LabEvent[]
}

export interface LabCreateOptions {
  photon_count?: number
  channel_noise?: number
  qber_threshold?: number
  sample_fraction?: number
  attack?: AttackKey
  attack_strength?: number
  eve_manual?: boolean
  seed?: number | null
}

export interface EveDecision {
  index: number
  intercept: boolean
  basis?: number | null
}

/** A refused step, carrying the engine's own reason code. */
export interface LabRefusal {
  code: string
  message: string
}

/* --- WebSocket event names, exactly as the backend emits them ------------- */

export type WsEventType =
  | 'connection_ready'
  | 'presence_updated'
  | 'status'
  | 'run_started'
  | 'run_finished'
  | 'run_paused'
  | 'run_resumed'
  | 'run_speed_changed'
  | 'run_stopped'
  | 'run_aborted'
  | 'command_rejected'
  | 'pong'
  | 'simulation_started'
  | 'photon_created'
  | 'photon_sent'
  | 'photon_intercepted'
  | 'photon_measured'
  | 'basis_matched'
  | 'basis_mismatch'
  | 'qber_updated'
  | 'secure_key_updated'
  | 'attack_started'
  | 'attack_finished'
  | 'authentication_verified'
  | 'authentication_failed'
  | 'simulation_completed'

export interface WsMessage {
  type: WsEventType
  payload: Record<string, unknown>
}

export type ConnectionState = 'connecting' | 'open' | 'reconnecting' | 'closed'

/* --- Research Engine Types (Hackathon Upgrade) --------------------------- */

export interface OptimizationResult {
  security_score: number
  threat_level: 'nominal' | 'guarded' | 'elevated' | 'critical'
  risk_category: string
  recommended_action: string
  privacy_amplification_strength: number
  final_key_length_recommendation: number
  score_breakdown: Record<string, number>
  reasoning: string[]
  session_accepted: boolean
  warning_level: 'none' | 'low' | 'medium' | 'high' | 'abort'
}

export interface ClassificationResult {
  label: string
  confidence: number
  description: string
  affected_metrics: string[]
  reasoning: string[]
  all_scores: Record<string, number>
  session_id?: string | null
}

export interface AdvisorReport {
  security_score: number
  threat_summary: string
  attack_confidence: Record<string, number>
  session_recommendation: 'ACCEPT' | 'REJECT' | 'ESCALATE' | 'MONITOR'
  recommendation_detail: string
  reasoning_steps: string[]
  historical_context: Record<string, unknown>
  anomaly_flags: string[]
}

export interface FullAnalysisResult {
  session_id?: string
  optimization: OptimizationResult
  classification: ClassificationResult
  advisor: AdvisorReport
}

export interface NoiseModelDescriptor {
  name: string
  label: string
  description: string
  param_label: string
  typical_range: [number, number]
}

export interface NoiseSimulationResult {
  session_id: string
  model: string
  probability: number
  original_photon_count: number
  photons_after_loss: number
  additional_errors: number
  original_qber: number
  new_qber: number
  qber_delta: number
  key_rate_delta: number
  description: string
  security_score_impact: string
}

export interface BenchmarkResult {
  photon_count: number
  run_index: number
  execution_time_ms: number
  key_rate: number
  qber: number
  sifted_length: number
  secure_key_length: number
  memory_peak_kb: number
  attack: string
  timestamp: string
}

export interface BenchmarkAggregate {
  photon_count: number
  runs: number
  avg_execution_time_ms: number
  avg_key_rate: number
  avg_qber: number
  avg_memory_peak_kb: number
  avg_secure_key_bits: number
  throughput_bits_per_ms: number
}

export interface BenchmarkSuite {
  photon_counts: number[]
  total_duration_s: number
  started_at: string
  completed_at: string
  aggregates: BenchmarkAggregate[]
  results: BenchmarkResult[]
}

export interface ResearchDashboardData {
  total_experiments: number
  generated_at: string
  qber_vs_noise: Array<{ channel_noise: number; qber: number; attack: string; secure: boolean }>
  qber_vs_attack: Array<{ attack: string; count: number; fraction: number; avg_qber: number; secure_count: number }>
  key_vs_pa: Array<{ sifted_length: number; secure_key_length: number; pa_fraction: number; qber: number }>
  performance_trend: Array<{ timestamp: string; key_rate: number; photon_count: number; secure_key_length: number }>
  attack_frequency: Array<{ attack: string; count: number; fraction: number; avg_qber: number; secure_count: number }>
  photon_loss_trend: Array<{ timestamp: string; loss_rate: number }>
  security_score_trend: Array<{ timestamp: string; security_score: number; threat_level: string }>
}
