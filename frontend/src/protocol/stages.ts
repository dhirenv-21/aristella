/**
 * The 16 stages of the BB84 protocol, defined in order.
 */

import type { ProtocolStage, StageDefinition, StageStatus } from './types'

export const STAGES: StageDefinition[] = [
  {
    id: 'session_created',
    index: 0,
    label: 'Session Created',
    description: 'A new QKD session is established. Participants join and roles are assigned.',
  },
  {
    id: 'plaintext_entered',
    index: 1,
    label: 'Plaintext Entered',
    description: 'Alice composes the secret message she wants to send to Bob.',
  },
  {
    id: 'bits_generated',
    index: 2,
    label: 'Random Bit Generation',
    description: 'Alice generates a random bit string using a quantum random number generator.',
  },
  {
    id: 'basis_generated',
    index: 3,
    label: 'Random Basis Generation',
    description: 'Alice randomly chooses a measurement basis (rectilinear + or diagonal ×) for each bit.',
  },
  {
    id: 'photon_encoding',
    index: 4,
    label: 'Photon Encoding',
    description: 'Each bit is encoded as a polarised photon using the chosen basis: |0⟩, |1⟩, |+⟩, or |−⟩.',
  },
  {
    id: 'quantum_transmission',
    index: 5,
    label: 'Quantum Channel Transmission',
    description: 'Photons travel through the quantum channel from Alice to Bob. Eve may intercept.',
  },
  {
    id: 'bob_basis_generated',
    index: 6,
    label: 'Bob Basis Generation',
    description: 'Bob independently and randomly selects a measurement basis for each incoming photon.',
  },
  {
    id: 'basis_comparison',
    index: 7,
    label: 'Basis Comparison',
    description: 'Alice and Bob publicly compare their basis choices over the classical channel. Only matching bases are kept.',
  },
  {
    id: 'sifted_key',
    index: 8,
    label: 'Sifted Key Generation',
    description: 'Bits where Alice and Bob used the same basis form the sifted key — roughly half the original bits.',
  },
  {
    id: 'qber_sampling',
    index: 9,
    label: 'QBER Sampling',
    description: 'A random subset of the sifted key is publicly sacrificed to estimate the Quantum Bit Error Rate.',
  },
  {
    id: 'error_correction',
    index: 10,
    label: 'Error Correction',
    description: 'Remaining errors are corrected using classical error-correction codes, leaking some information.',
  },
  {
    id: 'privacy_amplification',
    index: 11,
    label: 'Privacy Amplification',
    description: 'The key is shortened using universal hash functions to remove any information Eve may have.',
  },
  {
    id: 'encryption',
    index: 12,
    label: 'Encryption',
    description: 'Alice encrypts her plaintext using the final key as a one-time pad (XOR).',
  },
  {
    id: 'bob_decryption',
    index: 13,
    label: 'Bob Decryption',
    description: 'Bob decrypts the ciphertext using his copy of the key, recovering the original message.',
  },
  {
    id: 'security_verdict',
    index: 14,
    label: 'Security Verdict',
    description: 'The session is evaluated: was the channel secure? Was Eve detected? Is the key trustworthy?',
  },
  {
    id: 'report_generated',
    index: 15,
    label: 'Report Generation',
    description: 'A complete experiment report is generated with statistics, charts, and export options.',
  },
]

/** Ordered list of stage IDs. */
export const STAGE_ORDER: ProtocolStage[] = STAGES.map((s) => s.id)

/** Look up a stage definition by ID. */
export function getStage(id: ProtocolStage): StageDefinition {
  const stage = STAGES.find((s) => s.id === id)
  if (!stage) throw new Error(`Unknown stage: ${id}`)
  return stage
}

/** Get the index of a stage in the protocol order. */
export function stageIndex(id: ProtocolStage): number {
  return STAGE_ORDER.indexOf(id)
}

/** Check if stage `a` comes before stage `b`. */
export function isBefore(a: ProtocolStage, b: ProtocolStage): boolean {
  return stageIndex(a) < stageIndex(b)
}

/** Create the initial stage status map (first stage active, rest locked). */
export function initialStageStatuses(): Record<ProtocolStage, StageStatus> {
  const statuses = {} as Record<ProtocolStage, StageStatus>
  for (const stage of STAGES) {
    statuses[stage.id] = stage.index === 0 ? 'active' : 'locked'
  }
  return statuses
}
