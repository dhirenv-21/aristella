/**
 * Projection: authoritative simulation data → the 16-stage protocol view.
 *
 * The FastAPI engine remains the single source of truth for the physics. This
 * module never re-simulates anything; it reads what actually happened and
 * expresses it as protocol stages so the UI can teach the sequence.
 *
 * Pure functions only — no React, no DOM, no network. Components consume the
 * result through `protocolStore`, never by calling in here directly.
 */

import type { FlightPhoton, SimState } from '@/store/simulationStore'
import { photonColour, stateLabel } from './photon'
import { siftKey } from './crypto'
import { STAGES } from './stages'
import type {
  ProtocolPhoton,
  ProtocolStage,
  ProtocolState,
  QBERResult,
  StageStatus,
} from './types'

/* -------------------------------------------------------------------------- */
/*  Extra state the simulation stream does not carry                          */
/* -------------------------------------------------------------------------- */

export interface ProjectionExtras {
  /** Plaintext currently staged by Alice. */
  plaintext: string
  /** Result of Bob's decryption attempt, if he has made one. */
  decryption: { attempted: boolean; allowed: boolean; plaintext: string | null }
  /** Callsigns present on the bench, from the presence feed. */
  participants: { role: string; callsign: string }[]
}

/* -------------------------------------------------------------------------- */
/*  Photon mapping                                                            */
/* -------------------------------------------------------------------------- */

function toProtocolPhoton(p: FlightPhoton): ProtocolPhoton {
  const label = stateLabel(p.basis, p.bit)
  const status = p.lost
    ? 'lost'
    : p.error
      ? 'error'
      : p.matched === true
        ? 'matched'
        : p.matched === false
          ? 'discarded'
          : 'measured'

  return {
    index: p.index,
    bit: p.bit,
    basis: p.basis,
    stateLabel: label,
    colour: photonColour(label, status, p.intercepted),
    position: p.t,
    status,
    owner: p.measured ? 'bob' : p.intercepted ? 'eve' : 'channel',
    bobBasis: p.bobBasis,
    bobBit: p.bobBit,
    basisMatch: p.matched,
    eveIntercepted: p.intercepted,
    eveBasis: null,
    eveBit: null,
    evePassive: p.passive,
    errorIntroduced: p.error,
  }
}

/* -------------------------------------------------------------------------- */
/*  Stage derivation                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Decide how far the protocol has advanced.
 *
 * A stage is `completed` when the evidence for it exists in the simulation
 * record, `active` when it is the frontier, and `locked` beyond that. Stages
 * are never marked complete speculatively — the funnel and timeline would
 * otherwise claim work the backend has not actually done.
 */
export function deriveStageStatuses(
  sim: SimState,
  extras: ProjectionExtras,
): { statuses: Record<ProtocolStage, StageStatus>; current: ProtocolStage } {
  const summary = sim.summary
  const finished = sim.status === 'finished' && summary !== null
  const encrypted = sim.encrypted
  const transmitted = sim.counters.sent

  const done: Record<ProtocolStage, boolean> = {
    session_created: sim.sessionId !== null,
    plaintext_entered: extras.plaintext.trim().length > 0,
    bits_generated: sim.counters.created > 0,
    basis_generated: sim.counters.created > 0,
    photon_encoding: sim.counters.created > 0,
    quantum_transmission:
      transmitted > 0 && sim.counters.measured >= transmitted && sim.status !== 'running',
    bob_basis_generated: sim.counters.measured > 0,
    basis_comparison: sim.counters.matched + sim.counters.mismatched > 0,
    sifted_key: (summary?.sifted_length ?? 0) > 0,
    qber_sampling: summary !== null,
    error_correction: summary !== null,
    privacy_amplification: summary !== null,
    // Encryption only really happened if ciphertext exists and was not blocked.
    encryption: Boolean(encrypted && !encrypted.blocked),
    bob_decryption: extras.decryption.attempted,
    security_verdict: finished,
    report_generated: finished,
  }

  const statuses = {} as Record<ProtocolStage, StageStatus>
  let current: ProtocolStage = 'session_created'
  let frontierFound = false

  for (const stage of STAGES) {
    if (done[stage.id]) {
      statuses[stage.id] = 'completed'
    } else if (!frontierFound) {
      statuses[stage.id] = 'active'
      current = stage.id
      frontierFound = true
    } else {
      statuses[stage.id] = 'locked'
    }
  }

  // Every stage complete — park the cursor on the final stage.
  if (!frontierFound) {
    const last = STAGES[STAGES.length - 1]
    if (last) current = last.id
  }

  return { statuses, current }
}

/* -------------------------------------------------------------------------- */
/*  Full projection                                                           */
/* -------------------------------------------------------------------------- */

export function projectProtocolState(
  sim: SimState,
  records: FlightPhoton[],
  extras: ProjectionExtras,
): ProtocolState {
  const photons = records.map(toProtocolPhoton)

  const aliceBits = records.map((p) => p.bit)
  const aliceBases = records.map((p) => p.basis)
  // A photon that never reached a detector has no basis to compare against;
  // -1 keeps the arrays index-aligned without faking a measurement.
  const bobBases = records.map((p) => (p.bobBasis === null ? -1 : p.bobBasis))

  // Prefer the backend's own sifting decision over recomputing it from the
  // bases: it also accounts for lost photons, which have a basis on record but
  // never reached a detector. Value comparison is only a fallback for photons
  // still in flight, where no verdict has arrived yet.
  const matches: number[] = []
  const mismatches: number[] = []
  records.forEach((p, i) => {
    const matched = p.matched === null ? p.basis === p.bobBasis : p.matched && !p.lost
    if (matched) matches.push(i)
    else mismatches.push(i)
  })

  const aliceSiftedKey = siftKey(aliceBits, matches)
  const bobSiftedKey = matches.map((i) => records[i]?.bobBit ?? 0)

  const summary = sim.summary
  const qberResult: QBERResult | null = summary
    ? {
        qber: summary.qber,
        errors: Math.round(summary.qber * (summary.sample_size || 0)),
        sampleSize: summary.sample_size,
        threshold: summary.qber_threshold,
        exceeds: summary.qber > summary.qber_threshold,
      }
    : null

  const { statuses, current } = deriveStageStatuses(sim, extras)

  // The distilled key never leaves the backend — `keyPreview` is a truncated
  // sample, so it must never be used as a *length*. Sizes come from the
  // summary; the preview is only for display.
  const keyPreviewBits = sim.keyPreview.split('').map((c) => (c === '1' ? 1 : 0))

  return {
    sessionId: sim.sessionId,
    currentStage: current,
    stageStatuses: statuses,

    participants: extras.participants.map((p) => ({
      role: p.role as 'alice' | 'bob' | 'eve' | 'observer',
      callsign: p.callsign,
      joinedAt: 0,
      active: true,
    })),

    plaintext: extras.plaintext,
    aliceBits,
    aliceBases,

    photons,
    photonsSent: sim.counters.sent,
    photonsReceived: sim.counters.measured,

    bobBases,
    basisMatches: matches,
    basisMismatches: mismatches,

    aliceSiftedKey,
    bobSiftedKey,

    qberResult,
    qberSeries: sim.qberSeries.map((d) => ({ index: d.i, qber: d.qber })),

    // Reconciliation removes the sampled bits; privacy amplification then cuts
    // the remainder down by Eve's information bound.
    correctedKey: aliceSiftedKey.slice(
      0,
      Math.max(0, aliceSiftedKey.length - (summary?.sample_size ?? 0)),
    ),
    // Length is authoritative from the summary; the bits shown are the preview.
    amplifiedKey: keyPreviewBits,

    ciphertext: sim.encrypted?.hex_preview ?? '',
    decryptedText: extras.decryption.plaintext ?? '',

    verdict: summary
      ? {
          secure: summary.secure,
          reason: summary.aborted
            ? summary.authenticated
              ? 'Error rate exceeded the abort threshold — an eavesdropper disturbed the channel.'
              : 'Classical authentication failed — a relay is impersonating an endpoint.'
            : 'Error rate stayed within the bound and the classical channel authenticated.',
          threatLevel: summary.threat_level,
          keyLength: summary.secure_key_length,
          keyRate: summary.secure_key_rate,
        }
      : null,

    report: summary,

    attack: {
      strategy: sim.attack.strategy,
      strength: sim.attack.strength,
      active: sim.attack.active,
      label: sim.attack.label,
    },

    transmissionProgress:
      sim.counters.sent > 0 ? sim.counters.measured / sim.counters.sent : 0,
    transmissionActive: sim.status === 'running',

    events: sim.log.map((entry) => ({
      id: entry.id,
      timestamp: entry.at,
      stage: current,
      type: entry.type,
      message: entry.message,
      ...(entry.detail !== undefined ? { detail: entry.detail } : {}),
      level: entry.level,
      role: 'system' as const,
    })),
  }
}
