/**
 * protocolStore — the 16-stage protocol view of the live simulation.
 *
 * This store owns no physics. It subscribes to `simulationStore` (which carries
 * the authoritative backend stream) and republishes it through the projection in
 * `@/protocol/projection`, plus the small amount of state the stream cannot
 * carry: Alice's staged plaintext, Bob's decryption outcome, and which stage the
 * operator is currently inspecting.
 *
 * Components read from here via `useProtocol`; they never import the projection
 * or any `@/protocol` maths directly.
 */

import { projectProtocolState, type ProjectionExtras } from '@/protocol/projection'
import { STAGE_ORDER, stageIndex } from '@/protocol/stages'
import type { ProtocolStage, ProtocolState } from '@/protocol/types'
import { simulationStore } from './simulationStore'

export interface ProtocolView {
  /** The derived protocol state. */
  state: ProtocolState
  /**
   * Stage the operator is inspecting. Defaults to following the live frontier;
   * pinned once they click back through history.
   */
  inspecting: ProtocolStage
  /** True while the operator is pinned to an earlier stage. */
  pinned: boolean
}

class ProtocolStore {
  private extras: ProjectionExtras = {
    plaintext: '',
    decryption: { attempted: false, allowed: false, plaintext: null },
    participants: [],
  }

  private pinnedStage: ProtocolStage | null = null
  private view: ProtocolView
  private listeners = new Set<() => void>()
  private dirty = false

  constructor() {
    this.view = this.compute()
    // Always track the simulation feed. The projection itself is deferred until
    // something actually reads it, so an unmounted dock costs nothing — but a
    // panel mounted mid-run must never receive a snapshot from before it.
    simulationStore.subscribe(() => this.markDirty())
  }

  private compute(): ProtocolView {
    const sim = simulationStore.getState()
    this.extras.participants = sim.stations
    // `records` rather than `landed`: analysis must not depend on the canvas
    // having animated the photons across the screen.
    const state = projectProtocolState(sim, simulationStore.records, this.extras)
    const inspecting = this.pinnedStage ?? state.currentStage
    return { state, inspecting, pinned: this.pinnedStage !== null }
  }

  /** Mark stale and notify. Recomputation happens lazily in `getSnapshot`. */
  private markDirty(): void {
    this.dirty = true
    for (const listener of this.listeners) listener()
  }

  private refresh(): void {
    this.dirty = true
    for (const listener of this.listeners) listener()
  }

  getSnapshot = (): ProtocolView => {
    if (this.dirty) {
      this.dirty = false
      this.view = this.compute()
    }
    return this.view
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /**
   * Read-only peek at the extras the stream itself can't carry. Used by the
   * Observer replay path to derive a stage projection for a reconstructed
   * (non-live) snapshot without duplicating this bookkeeping — plaintext and
   * decryption outcome are facts about the run, not moment-in-time state a
   * scrub needs to undo.
   */
  getExtras(): ProjectionExtras {
    return this.extras
  }

  /* --- Operator intent ---------------------------------------------------- */

  /** Pin the inspector to a stage. Passing `null` resumes following the live frontier. */
  inspect(stage: ProtocolStage | null): void {
    this.pinnedStage = stage
    this.refresh()
  }

  /** Step the inspector one stage in either direction, clamped to the run's progress. */
  step(delta: number): void {
    const current = this.view.inspecting
    const next = STAGE_ORDER[stageIndex(current) + delta]
    if (!next) return
    // Never walk into a stage the protocol has not reached.
    if (this.view.state.stageStatuses[next] === 'locked') return
    this.inspect(next)
  }

  setPlaintext(plaintext: string): void {
    if (this.extras.plaintext === plaintext) return
    this.extras.plaintext = plaintext
    this.refresh()
  }

  setDecryption(result: { allowed: boolean; plaintext: string | null }): void {
    this.extras.decryption = { attempted: true, ...result }
    this.refresh()
  }

  /** Clear per-run state when a new transmission starts. */
  resetRun(): void {
    this.extras.decryption = { attempted: false, allowed: false, plaintext: null }
    this.pinnedStage = null
    this.refresh()
  }
}

export const protocolStore = new ProtocolStore()
