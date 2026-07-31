/**
 * Whether the Observer Command Center is following the live tail or pinned to
 * a scrubbed replay position.
 *
 * `null` means "follow live" — every panel reads straight from the real
 * `simulationStore`. A non-null value means Region 7's scrubber has pinned the
 * whole console to a reconstructed point in the past (see `reconstructAt.ts`),
 * and every panel must read from that snapshot instead — this context is the
 * single switch that makes "replay everything" true without each panel having
 * to know how replay works.
 */

import { createContext, useContext, type ReactNode } from 'react'
import type { ObserverSnapshot } from './reconstructAt'

const ObserverSnapshotContext = createContext<ObserverSnapshot | null>(null)

export function ObserverSnapshotProvider({
  value,
  children,
}: {
  value: ObserverSnapshot | null
  children: ReactNode
}) {
  return (
    <ObserverSnapshotContext.Provider value={value}>{children}</ObserverSnapshotContext.Provider>
  )
}

/** `null` when following the live tail. */
export function useObserverSnapshot(): ObserverSnapshot | null {
  return useContext(ObserverSnapshotContext)
}
