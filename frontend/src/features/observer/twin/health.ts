/**
 * Quantum Twin Health — an application-layer composite score, not BB84 itself.
 *
 * The backend only computes its authoritative `channel_integrity` once, in the
 * final `summary` (see `bb84.py::_post_process`). Everything before that arrives
 * live — QBER, authentication, attack presence, key rate — so this derives a
 * live approximation from those same streaming fields, and steps aside for the
 * authoritative number the moment a run finishes.
 *
 * Pure function, no React — mirrors `protocol/projection.ts`'s shape.
 */

import type { SimState } from '@/store/simulationStore'

export type TwinHealthLabel = 'Healthy' | 'Guarded' | 'Elevated Risk' | 'Critical'

export interface TwinHealth {
  /** 0–100. */
  score: number
  label: TwinHealthLabel
  tone: 'nominal' | 'guarded' | 'elevated' | 'critical'
  /** True once this is the backend's own number rather than a live estimate. */
  authoritative: boolean
}

const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v))

function labelFor(score: number): { label: TwinHealthLabel; tone: TwinHealth['tone'] } {
  if (score >= 80) return { label: 'Healthy', tone: 'nominal' }
  if (score >= 55) return { label: 'Guarded', tone: 'guarded' }
  if (score >= 30) return { label: 'Elevated Risk', tone: 'elevated' }
  return { label: 'Critical', tone: 'critical' }
}

export function computeTwinHealth(sim: SimState): TwinHealth {
  if (sim.summary) {
    const score = Math.round(clamp(sim.summary.channel_integrity) * 100)
    return { score, ...labelFor(score), authoritative: true }
  }

  const qberTerm = 1 - clamp(sim.qber / Math.max(sim.threshold, 0.001))
  const authTerm = sim.auth.status === 'failed' ? 0 : 1
  const attackTerm = sim.attack.active ? 1 - sim.attack.strength * 0.6 : 1
  const keyTerm = sim.counters.sifted > 0 ? clamp(sim.keyRate * 3) : 1

  const score = Math.round(
    100 * (0.4 * qberTerm + 0.25 * authTerm + 0.2 * attackTerm + 0.15 * keyTerm),
  )
  return { score, ...labelFor(score), authoritative: false }
}
