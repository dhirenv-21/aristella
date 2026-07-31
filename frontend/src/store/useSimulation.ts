import { useRef, useSyncExternalStore } from 'react'
import { simulationStore, type SimState } from './simulationStore'

/**
 * Selector-based subscription. The store replaces its state object wholesale,
 * so a cached last-result guard keeps object selectors from tearing or looping.
 */
export function useSim<T>(
  selector: (state: SimState) => T,
  isEqual: (a: T, b: T) => boolean = Object.is,
): T {
  const cache = useRef<{ value: T } | null>(null)

  const getSnapshot = (): T => {
    const next = selector(simulationStore.getState())
    if (cache.current && isEqual(cache.current.value, next)) {
      return cache.current.value
    }
    cache.current = { value: next }
    return next
  }

  return useSyncExternalStore(simulationStore.subscribe, getSnapshot, getSnapshot)
}

/**
 * Shallow equality for selectors that build small objects.
 *
 * Deliberately unconstrained: selectors return interfaces (no implicit index
 * signature) and bare primitives as well as inline object literals, and all
 * three need to pass through the same comparator.
 */
export function shallow<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) {
    return false
  }
  const recordA = a as Record<string, unknown>
  const recordB = b as Record<string, unknown>
  const keys = Object.keys(recordA)
  if (keys.length !== Object.keys(recordB).length) return false
  return keys.every((key) => Object.is(recordA[key], recordB[key]))
}

/* --- Common selectors, defined once so identities stay stable ------------- */

export const selectConnection = (s: SimState) => s.connection
export const selectLatency = (s: SimState) => s.latencyMs
export const selectPhotonCount = (s: SimState) => s.photonCount
export const selectStatus = (s: SimState) => s.status
export const selectSessionId = (s: SimState) => s.sessionId
export const selectCounters = (s: SimState) => s.counters
export const selectQber = (s: SimState) => s.qber
export const selectThreshold = (s: SimState) => s.threshold
export const selectQberSeries = (s: SimState) => s.qberSeries
export const selectAuth = (s: SimState) => s.auth
export const selectAttack = (s: SimState) => s.attack
export const selectSummary = (s: SimState) => s.summary
export const selectLog = (s: SimState) => s.log
export const selectStations = (s: SimState) => s.stations
export const selectSpeed = (s: SimState) => s.speed
export const selectThreat = (s: SimState) => s.threat
export const selectEncrypted = (s: SimState) => s.encrypted

export const selectKey = (s: SimState) => ({
  length: s.keyLength,
  rate: s.keyRate,
  preview: s.keyPreview,
  eveInfo: s.eveInfo,
  leak: s.leakFraction,
})

export const selectProgress = (s: SimState) =>
  s.totalEvents > 0 ? Math.min(1, s.cursor / s.totalEvents) : 0

export { simulationStore }
export type { SimState }
