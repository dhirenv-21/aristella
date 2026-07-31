/**
 * Detector Verdict — an explainable, rule-based heuristic. No AI.
 *
 * Deliberately restricted to signals a real detector could observe: QBER,
 * authentication state, photon loss, and basis-match asymmetry. It never reads
 * `attack.active`/`bitsLearned` (Observer-only, omniscient fields) — that
 * exclusion is the whole point. A stealthy strategy (beam splitting, photon
 * number splitting, MITM before the auth check lands) is *supposed* to leave
 * this heuristic unconvinced, exactly as BB84 predicts.
 *
 * `computeAttackSignatureGuess` reuses the same four signals to pick the
 * catalogue profile whose documented behaviour best matches what's actually
 * observed, so the Detector Verdict graph and the AI Commentary line never
 * disagree — one engine, two presentations.
 */

import type { SimState } from '@/store/simulationStore'
import { useAttacks } from '@/store/useAttacks'
import type { AttackProfile } from '@/types'

const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v))

export interface DetectorSignals {
  qberSignal: number
  authSignal: number
  lossSignal: number
  asymmetrySignal: number
}

export interface DetectorVerdict {
  signals: DetectorSignals
  /** Weighted 0–1 score the four signals add up to. */
  guessScore: number
  /** True once guessScore crosses the detection threshold. */
  detected: boolean
  /** Same as guessScore, named for display. */
  confidence: number
  /** Omniscient — only Observer is allowed to know this for comparison. */
  groundTruth: boolean
}

export function computeDetectorSignals(sim: SimState): DetectorSignals {
  const totalCompared = sim.counters.matched + sim.counters.mismatched
  return {
    qberSignal: clamp((sim.qber - sim.threshold * 0.5) / Math.max(sim.threshold, 0.001)),
    authSignal: sim.auth.status === 'failed' ? 1 : 0,
    lossSignal: clamp((sim.counters.lost / Math.max(1, sim.counters.sent) - 0.05) / 0.15),
    asymmetrySignal:
      totalCompared > 0
        ? clamp(Math.abs(sim.counters.matched / totalCompared - 0.5) / 0.15)
        : 0,
  }
}

const DETECTION_THRESHOLD = 0.35

export function computeDetectorVerdict(sim: SimState): DetectorVerdict {
  const signals = computeDetectorSignals(sim)
  const guessScore =
    0.45 * signals.qberSignal +
    0.35 * signals.authSignal +
    0.1 * signals.lossSignal +
    0.1 * signals.asymmetrySignal

  return {
    signals,
    guessScore,
    detected: guessScore > DETECTION_THRESHOLD,
    confidence: clamp(guessScore),
    groundTruth: sim.attack.strategy !== 'none' && sim.attack.strategy !== 'no_eve',
  }
}

export interface AttackSignatureGuess {
  profile: AttackProfile
  confidence: number
}

/**
 * Which catalogue entry best explains what's currently observable — nearest
 * `expected_qber` among profiles matching the observed authentication outcome.
 */
export function computeAttackSignatureGuess(sim: SimState): AttackSignatureGuess {
  const { detected, confidence, signals } = computeDetectorVerdict(sim)
  const catalogue = useAttacks.getState().attacks

  if (!detected) {
    const clean = useAttacks.getState().getAttack('no_eve')
    return { profile: clean, confidence: 1 - confidence }
  }

  const authFailed = signals.authSignal > 0.5
  const candidates = catalogue.filter((p) => p.id !== 'no_eve' && p.key !== 'none')
  const pool = authFailed
    ? candidates.filter((p) => p.breaks_authentication)
    : candidates.filter((p) => !p.breaks_authentication)
  const searchIn = pool.length > 0 ? pool : candidates

  let best = searchIn[0]
  let bestDelta = Infinity
  for (const profile of searchIn) {
    const delta = Math.abs(profile.expected_qber - sim.qber)
    if (delta < bestDelta) {
      bestDelta = delta
      best = profile
    }
  }

  return { profile: best ?? candidates[0]!, confidence }
}
