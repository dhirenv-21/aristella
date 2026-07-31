import { useRef, useSyncExternalStore } from 'react'
import { protocolStore, type ProtocolView } from './protocolStore'
import { shallow } from './useSimulation'

/**
 * Selector subscription over the protocol projection.
 *
 * Mirrors `useSim`: the store replaces its snapshot wholesale, so a cached
 * last-result guard keeps object selectors from tearing or looping.
 */
export function useProtocol<T>(
  selector: (view: ProtocolView) => T,
  isEqual: (a: T, b: T) => boolean = Object.is,
): T {
  const cache = useRef<{ value: T } | null>(null)

  const getSnapshot = (): T => {
    const next = selector(protocolStore.getSnapshot())
    if (cache.current && isEqual(cache.current.value, next)) {
      return cache.current.value
    }
    cache.current = { value: next }
    return next
  }

  return useSyncExternalStore(protocolStore.subscribe, getSnapshot, getSnapshot)
}

/* --- Stable selectors ----------------------------------------------------- */

export const selectStageStatuses = (v: ProtocolView) => v.state.stageStatuses
export const selectCurrentStage = (v: ProtocolView) => v.state.currentStage
export const selectInspecting = (v: ProtocolView) => v.inspecting
export const selectPinned = (v: ProtocolView) => v.pinned
export const selectBasisData = (v: ProtocolView) => ({
  aliceBases: v.state.aliceBases,
  bobBases: v.state.bobBases,
  aliceBits: v.state.aliceBits,
  matches: v.state.basisMatches,
  mismatches: v.state.basisMismatches,
})
export const selectVerdict = (v: ProtocolView) => v.state.verdict
export const selectQberResult = (v: ProtocolView) => v.state.qberResult
export const selectProtocolAttack = (v: ProtocolView) => v.state.attack
export const selectParticipants = (v: ProtocolView) => v.state.participants
export const selectKeyStages = (v: ProtocolView) => {
  // Privacy amplification's output *is* the distilled key, so both final stages
  // read the authoritative length. `amplifiedKey` holds only a preview sample
  // and must never be measured.
  const distilled = v.state.report?.secure_key_length ?? 0
  return {
    raw: v.state.aliceBits.length,
    matched: v.state.basisMatches.length,
    sifted: v.state.aliceSiftedKey.length,
    corrected: v.state.correctedKey.length,
    amplified: distilled,
    final: v.state.verdict?.secure === false ? 0 : distilled,
  }
}

export { protocolStore, shallow }
export type { ProtocolView }
