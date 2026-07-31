/**
 * Current protocol stage, replay-aware.
 *
 * `protocolStore`'s own projection is live-only, and fully duplicating it for
 * the reconstructed-snapshot path is out of scope here (see `reconstructAt.ts`
 * — plaintext/decryption extras are facts about the run that don't need
 * undoing on scrub). This reuses the same pure `deriveStageStatuses` the live
 * store calls, against whichever `SimState` is currently effective, so the
 * stage badge is correct both live and while pinned to a replay cursor.
 */

import { deriveStageStatuses } from '@/protocol/projection'
import { protocolStore } from '@/store/protocolStore'
import { useObserverSim } from './useObserverSim'

export function useObserverStage() {
  return useObserverSim((sim) => deriveStageStatuses(sim, protocolStore.getExtras()))
}
