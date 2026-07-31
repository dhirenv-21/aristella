/**
 * The transmission queue — photons crossing the fibre one at a time.
 *
 * The engine resolves the whole channel in a single call, which is correct: a
 * burst either happened or it did not, and pretending otherwise would let the
 * interface disagree with the server about where the protocol is. But
 * *displaying* it as an instant jump throws away the one moment where BB84 is
 * legible — a photon leaving Alice, being alone in the fibre, and arriving.
 *
 * So the delay lives here, in the presentation, and nowhere near the protocol
 * state. This hook derives a per-photon phase from the authoritative stage plus
 * a local clock. Nothing it returns can advance the protocol, and a window that
 * joins late (or reloads) sees every photon already arrived rather than a replay
 * of an event it missed.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { LAB_STAGE_ORDER, type LabPhotonView, type LabView } from '@/types'

/** Where one photon is, as far as the operator is concerned. */
export type PhotonPhase =
  | 'pending' // no bit or basis yet
  | 'ready' // encoded, holding in the queue
  | 'flying' // in the fibre
  | 'arrived' // at Bob's bench, not yet measured
  | 'measured' // Bob read his detector
  | 'compared' // bases announced
  | 'kept' // survived sifting
  | 'discarded' // bases disagreed
  | 'lost' // never reached the detector

const IN_FLIGHT = LAB_STAGE_ORDER.indexOf('in_flight')
const MEASURED = LAB_STAGE_ORDER.indexOf('measured')
const COMPARED = LAB_STAGE_ORDER.indexOf('compared')
const ENCODED = LAB_STAGE_ORDER.indexOf('encoded')

/** How long one photon spends in the fibre, in ticks. */
const FLIGHT_TICKS = 3

/**
 * The whole queue should launch in about two seconds regardless of how many
 * photons are in it — a 32-photon run at a fixed cadence would outstay its
 * welcome, and an 8-photon one would be over before anyone looked up.
 */
const tickFor = (count: number): number =>
  Math.round(Math.min(180, Math.max(55, 2200 / Math.max(1, count))))

const prefersReducedMotion = (): boolean => {
  if (typeof window === 'undefined') return false
  if (document.documentElement.dataset['motion'] === 'reduced') return true
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

export interface TransmissionQueue {
  /** Phase for photon `index`, given the whole view. */
  phaseOf: (photon: LabPhotonView) => PhotonPhase
  /** True while photons are still leaving Alice's bench. */
  launching: boolean
  /** How many have left the bench so far. */
  released: number
  /** How many have reached Bob. */
  landed: number
}

export function useTransmissionQueue(view: LabView | null): TransmissionQueue {
  const sessionId = view?.session_id ?? null
  const count = view?.photons.length ?? 0
  const stageIndex = view?.stage_index ?? 0
  const airborne = stageIndex >= IN_FLIGHT && count > 0
  // Manual Eve holds the queue mid-flight on purpose; the photons genuinely
  // have not arrived, so the animation must stop there rather than race past
  // her and show Bob a bench full of photons she is still holding.
  const heldByEve = view?.awaiting_eve ?? false

  const [, forceRender] = useState(0)
  const tickMs = tickFor(count)

  /**
   * Everything this window knows about the launch it is watching.
   *
   * Two facts, kept together because they are decided at the same instant:
   *
   * `sawPreflight` — whether this window was here *before* the photons left. A
   * console that joins, or reloads, after the transmission has already happened
   * must not replay it: the photons arrived, and animating them back into the
   * fibre would be a window narrating a moment it was not present for.
   *
   * `startedAt` — wall-clock, not a tick count. A background tab has its timers
   * throttled hard, to once a second and eventually once a minute. Counting
   * interval fires would strand that window's queue halfway across the fibre for
   * as long as nobody looked at it; deriving position from elapsed time makes a
   * throttled tab merely choppy, and it catches up the moment it is fronted.
   *
   * Both are settled during render rather than in an effect, because an effect
   * runs one frame too late — long enough to paint a queue that has not launched
   * as a queue that has already arrived.
   */
  const flight = useRef<{
    session: string | null
    sawPreflight: boolean
    startedAt: number | null
  }>({ session: null, sawPreflight: false, startedAt: null })

  if (flight.current.session !== sessionId) {
    flight.current = { session: sessionId, sawPreflight: !airborne, startedAt: null }
  } else if (!airborne) {
    flight.current.sawPreflight = true
    flight.current.startedAt = null
  }

  const animate = airborne && flight.current.sawPreflight && !prefersReducedMotion()
  if (animate && flight.current.startedAt === null) {
    flight.current.startedAt = Date.now()
  }

  useEffect(() => {
    if (!animate) return
    const started = flight.current.startedAt
    const total = (count + FLIGHT_TICKS) * tickMs
    const id = window.setInterval(() => {
      forceRender((n) => n + 1)
      if (started !== null && Date.now() - started >= total) window.clearInterval(id)
    }, tickMs)
    return () => window.clearInterval(id)
    // Re-running on `sessionId` is what makes a restart replay the launch.
  }, [animate, count, sessionId, tickMs])

  const tick =
    animate && flight.current.startedAt !== null
      ? Math.floor((Date.now() - flight.current.startedAt) / tickMs)
      : count + FLIGHT_TICKS

  const released = airborne ? Math.min(count, tick) : 0
  const landed = heldByEve ? 0 : airborne ? Math.min(count, tick - FLIGHT_TICKS) : 0
  const launching = airborne && (heldByEve ? released < count : landed < count)

  const phaseOf = useMemo(() => {
    return (photon: LabPhotonView): PhotonPhase => {
      if (photon.lost) return 'lost'

      // Past comparison the verdict is the honest label, whatever the clock says.
      if (stageIndex >= COMPARED && photon.sifted !== null) {
        return photon.sifted ? 'kept' : 'discarded'
      }
      if (stageIndex >= COMPARED) return 'compared'
      if (stageIndex >= MEASURED) return 'measured'

      if (airborne) {
        const position = photon.index
        if (position >= released) return 'ready'
        if (position >= landed) return 'flying'
        // Arrived, but Bob only counts as having measured once the engine says so.
        return stageIndex >= MEASURED ? 'measured' : 'arrived'
      }

      if (stageIndex >= ENCODED) return 'ready'
      return photon.alice_basis === null || photon.alice_basis < 0 ? 'pending' : 'ready'
    }
  }, [stageIndex, airborne, released, landed])

  return { phaseOf, launching, released, landed }
}

/* -------------------------------------------------------------------------- */
/*  Presentation                                                              */
/* -------------------------------------------------------------------------- */

export const PHASE_LABEL: Record<PhotonPhase, string> = {
  pending: 'Waiting',
  ready: 'Ready',
  flying: 'Flying',
  arrived: 'Arrived',
  measured: 'Measured',
  compared: 'Compared',
  kept: 'Kept',
  discarded: 'Discarded',
  lost: 'Lost',
}

/**
 * Phase colour. Every phase also carries its own word, so the colour is a
 * second signal rather than the only one.
 */
export const PHASE_CLASS: Record<PhotonPhase, string> = {
  pending: 'border-ink/12 bg-ink/[0.04] text-ink-faint',
  ready: 'border-ink/15 bg-ink/[0.05] text-ink-soft',
  flying: 'border-quantum/40 bg-quantum/12 text-quantum-bright',
  arrived: 'border-photon/40 bg-photon/12 text-photon',
  measured: 'border-bob/35 bg-bob/10 text-bob',
  compared: 'border-ink/15 bg-ink/[0.05] text-ink-soft',
  kept: 'border-nominal/40 bg-nominal/12 text-nominal',
  discarded: 'border-elevated/35 bg-elevated/10 text-elevated',
  lost: 'border-ink/12 bg-ink/[0.04] text-ink-faint',
}

/** True while this photon is somewhere between the two benches. */
export const isInFibre = (phase: PhotonPhase): boolean => phase === 'flying'
