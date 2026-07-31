/**
 * A capped, client-side history of attack intensity over the course of a run.
 *
 * `simulationStore` only ever carries the *current* attack strength — nothing
 * upstream records how it moved over time, which the Adaptive-Eve intensity
 * graph and a couple of the Attack Signature mini-visuals need. This samples
 * already-live fields (`attack.strength`, `qber`) into a ring buffer, the same
 * way `qberSeries` caps itself at 160 entries so a demo left running never
 * grows memory unboundedly. It is new *state*, not new *data* — every sample is
 * a snapshot of numbers already streaming from the backend.
 */

import { useEffect, useRef, useState } from 'react'
import { useSim, selectAttack, selectQber, selectStatus, selectSessionId, shallow } from '@/store/useSimulation'

export interface IntensitySample {
  i: number
  strength: number
  qber: number
}

const MAX_SAMPLES = 160
const SAMPLE_INTERVAL_MS = 300

export function useAttackIntensityHistory(): IntensitySample[] {
  const attack = useSim(selectAttack, shallow)
  const qber = useSim(selectQber)
  const status = useSim(selectStatus)
  const sessionId = useSim(selectSessionId)

  const [samples, setSamples] = useState<IntensitySample[]>([])
  const countRef = useRef(0)
  // Read inside the interval without restarting it on every tick — qber can
  // change many times a second, and the sampler must keep its own cadence
  // rather than being re-armed out from under it.
  const latestRef = useRef({ strength: attack.strength, qber })
  latestRef.current = { strength: attack.strength, qber }

  // A new run is a new story — never splice two runs' intensity together.
  useEffect(() => {
    setSamples([])
    countRef.current = 0
  }, [sessionId])

  useEffect(() => {
    if (status !== 'running') return
    const id = window.setInterval(() => {
      const { strength, qber: currentQber } = latestRef.current
      setSamples((prev) => {
        const next = [...prev, { i: countRef.current++, strength, qber: currentQber }]
        return next.length > MAX_SAMPLES ? next.slice(-MAX_SAMPLES) : next
      })
    }, SAMPLE_INTERVAL_MS)
    return () => window.clearInterval(id)
  }, [status])

  return samples
}
