/**
 * Protocol-specific types for the BB84 interactive simulator.
 *
 * These types model the full protocol state machine, photon lifecycle, and
 * stage progression. They are consumed by the BB84Engine and all simulator
 * React components.
 */

import type { AttackKey, SimulationSummary, ThreatLevel } from '@/types'

/* -------------------------------------------------------------------------- */
/*  Stages                                                                    */
/* -------------------------------------------------------------------------- */

export type ProtocolStage =
  | 'session_created'
  | 'plaintext_entered'
  | 'bits_generated'
  | 'basis_generated'
  | 'photon_encoding'
  | 'quantum_transmission'
  | 'bob_basis_generated'
  | 'basis_comparison'
  | 'sifted_key'
  | 'qber_sampling'
  | 'error_correction'
  | 'privacy_amplification'
  | 'encryption'
  | 'bob_decryption'
  | 'security_verdict'
  | 'report_generated'

export type StageStatus = 'locked' | 'active' | 'completed'

export interface StageDefinition {
  id: ProtocolStage
  index: number
  label: string
  description: string
}

/* -------------------------------------------------------------------------- */
/*  Photons                                                                   */
/* -------------------------------------------------------------------------- */

export type PhotonColour = 'blue' | 'purple' | 'green' | 'orange' | 'red'

export type PhotonStatus =
  | 'pending'
  | 'encoded'
  | 'in_flight'
  | 'intercepted'
  | 'measured'
  | 'matched'
  | 'discarded'
  | 'error'
  | 'lost'

export interface ProtocolPhoton {
  index: number
  /** Alice's random bit. */
  bit: number
  /** Alice's random basis: 0 = rectilinear (+), 1 = diagonal (×). */
  basis: number
  /** Quantum state label: |0⟩, |1⟩, |+⟩, |−⟩. */
  stateLabel: string
  /** Display colour for the photon. */
  colour: PhotonColour
  /** Normalised position 0 (Alice) → 1 (Bob). */
  position: number
  /** Current lifecycle status. */
  status: PhotonStatus
  /** Which party owns/is processing this photon. */
  owner: 'alice' | 'channel' | 'eve' | 'bob'

  /* --- Bob's measurement --- */
  bobBasis: number | null
  bobBit: number | null
  basisMatch: boolean | null

  /* --- Eve's interception --- */
  eveIntercepted: boolean
  eveBasis: number | null
  eveBit: number | null
  evePassive: boolean
  errorIntroduced: boolean
}

/* -------------------------------------------------------------------------- */
/*  Participants                                                              */
/* -------------------------------------------------------------------------- */

export interface Participant {
  role: 'alice' | 'bob' | 'eve' | 'observer'
  callsign: string
  joinedAt: number
  active: boolean
}

/* -------------------------------------------------------------------------- */
/*  Attack configuration                                                      */
/* -------------------------------------------------------------------------- */

export interface AttackConfig {
  strategy: AttackKey
  strength: number
  active: boolean
  label: string
}

/* -------------------------------------------------------------------------- */
/*  QBER result                                                               */
/* -------------------------------------------------------------------------- */

export interface QBERResult {
  qber: number
  errors: number
  sampleSize: number
  threshold: number
  exceeds: boolean
}

/* -------------------------------------------------------------------------- */
/*  Protocol State (the full snapshot)                                         */
/* -------------------------------------------------------------------------- */

export interface ProtocolState {
  /** Unique session identifier. */
  sessionId: string | null
  /** Current active stage. */
  currentStage: ProtocolStage
  /** Status of every stage. */
  stageStatuses: Record<ProtocolStage, StageStatus>

  /** Session participants. */
  participants: Participant[]

  /* --- Stage 2: Plaintext --- */
  plaintext: string

  /* --- Stage 3: Alice's bits --- */
  aliceBits: number[]

  /* --- Stage 4: Alice's bases --- */
  aliceBases: number[]

  /* --- Stage 5–6: Photons --- */
  photons: ProtocolPhoton[]
  photonsSent: number
  photonsReceived: number

  /* --- Stage 7: Bob's bases --- */
  bobBases: number[]

  /* --- Stage 8: Basis comparison --- */
  basisMatches: number[]
  basisMismatches: number[]

  /* --- Stage 9: Sifted key --- */
  aliceSiftedKey: number[]
  bobSiftedKey: number[]

  /* --- Stage 10: QBER --- */
  qberResult: QBERResult | null
  qberSeries: { index: number; qber: number }[]

  /* --- Stage 11: Error correction --- */
  correctedKey: number[]

  /* --- Stage 12: Privacy amplification --- */
  amplifiedKey: number[]

  /* --- Stage 13: Encryption --- */
  ciphertext: string

  /* --- Stage 14: Decryption --- */
  decryptedText: string

  /* --- Stage 15: Verdict --- */
  verdict: {
    secure: boolean
    reason: string
    threatLevel: ThreatLevel
    keyLength: number
    keyRate: number
  } | null

  /* --- Stage 16: Report --- */
  report: SimulationSummary | null

  /* --- Attack --- */
  attack: AttackConfig

  /* --- Transmission progress --- */
  transmissionProgress: number
  transmissionActive: boolean

  /* --- Event log --- */
  events: ProtocolEvent[]
}

/* -------------------------------------------------------------------------- */
/*  Protocol Events (for the live event timeline)                              */
/* -------------------------------------------------------------------------- */

export interface ProtocolEvent {
  id: number
  timestamp: number
  stage: ProtocolStage
  type: string
  message: string
  detail?: string
  level: 'info' | 'good' | 'warn' | 'bad' | 'quantum'
  role?: 'alice' | 'bob' | 'eve' | 'observer' | 'system'
}
