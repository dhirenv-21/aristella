/**
 * Digital Twin Prediction — live extrapolation of where this run is heading,
 * before it finishes.
 *
 * Deliberately simple: this is a linear projection from partial data, not a
 * client-side reimplementation of the backend's exact privacy-amplification
 * math (reconciliation leak, Holevo bound). "The server owns the protocol
 * state" — the moment `summary` exists, the prediction snaps to it instead of
 * projecting. The UI must label this "estimated" while a run is in flight.
 */

import type { SimState } from '@/store/simulationStore'
import { useAttacks } from '@/store/useAttacks'
import { computeTwinHealth, type TwinHealth } from './health'

export interface TwinPrediction {
  predictedQber: number
  predictedKeyLength: number
  predictedVerdict: 'Likely secure' | 'Likely compromised' | 'Watch authentication'
  predictedTrust: TwinHealth
  /** False once the run has actually finished and these numbers are authoritative. */
  estimated: boolean
}

const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v))

export function computeLivePrediction(sim: SimState): TwinPrediction {
  if (sim.summary) {
    return {
      predictedQber: sim.summary.true_qber,
      predictedKeyLength: sim.summary.secure_key_length,
      predictedVerdict: sim.summary.secure ? 'Likely secure' : 'Likely compromised',
      predictedTrust: computeTwinHealth(sim),
      estimated: false,
    }
  }

  // The running estimator the backend itself streams (qber_updated fires every
  // 8 sifted bits) is already the best live guess at the final rate.
  const predictedQber = sim.qber

  const predictedSiftedTotal =
    sim.photonCount > 0 && sim.counters.sent > 0
      ? (sim.counters.sifted / sim.counters.sent) * sim.photonCount
      : sim.counters.sifted

  // A deliberately simple discount — QBER as an information-leakage proxy —
  // not the backend's exact 1.16*h2(QBER) reconciliation-leak formula.
  const predictedKeyLength = Math.max(
    0,
    Math.round(predictedSiftedTotal * 0.75 * clamp(1 - 2 * predictedQber)),
  )

  const profile = useAttacks.getState().getAttack(sim.attack.strategy)
  const predictedVerdict: TwinPrediction['predictedVerdict'] =
    predictedQber > sim.threshold
      ? 'Likely compromised'
      : profile.breaks_authentication
        ? 'Watch authentication'
        : 'Likely secure'

  // Project the twin-health formula onto the extrapolated end state rather
  // than the current one — same engine, a different time horizon.
  const projected: SimState = {
    ...sim,
    qber: predictedQber,
    counters: { ...sim.counters, sifted: Math.round(predictedSiftedTotal) },
    keyRate: sim.counters.sent > 0 ? predictedKeyLength / sim.photonCount || sim.keyRate : sim.keyRate,
  }

  return {
    predictedQber,
    predictedKeyLength,
    predictedVerdict,
    predictedTrust: computeTwinHealth(projected),
    estimated: true,
  }
}
