/**
 * The one hook every Observer panel reads simulation state through.
 *
 * Behaves exactly like `useSim` while following the live tail. The moment
 * Region 7 pins a replay cursor, every panel using this hook transparently
 * starts reading the reconstructed snapshot instead — that's what makes
 * "replay everything" true rather than "replay the photon strip."
 *
 * Deliberately does *not* pass `selector` straight into `useSyncExternalStore`
 * (via `useSim`) the way a plain field-access selector would: several
 * `twin/*` selectors (`computeTwinHealth`, `computeLivePrediction`, etc.)
 * return a freshly-built object on every call. Handed directly to
 * `useSyncExternalStore`, that reads as "the store changed" on every render —
 * React re-renders, calls getSnapshot again, gets another new object, and
 * loops ("Maximum update depth exceeded"). Instead this subscribes to the
 * store with a stable identity selector (`simulationStore` only ever swaps
 * `getState()`'s reference on an actual commit — see `simulationStore.ts`'s
 * `commit()`), and only *derives* through the caller's selector inside a
 * `useMemo` keyed on that stable reference. The store subscription never sees
 * an unstable snapshot; the derivation still re-runs exactly when the
 * underlying data actually changes.
 */

import { useMemo } from 'react'
import { useSim, type SimState } from '@/store/useSimulation'
import { useObserverSnapshot } from './ObserverSnapshotContext'

const identity = (s: SimState): SimState => s

export function useObserverSim<T>(selector: (state: SimState) => T): T {
  // Stable regardless of replay state — the store only replaces this
  // reference on a genuine commit, so subscribing to it never trips
  // useSyncExternalStore's "snapshot changed every call" loop guard.
  const liveSim = useSim(identity)
  const pinned = useObserverSnapshot()
  const effectiveSim = pinned ? pinned.sim : liveSim

  // Re-derives only when the underlying SimState reference actually changes —
  // `selector` may be a fresh inline function per render at some call sites,
  // but it is a pure function of `effectiveSim`, so omitting it from the deps
  // is intentional: including it would just make those call sites re-derive
  // every render for no behavioural difference.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => selector(effectiveSim), [effectiveSim])
}
