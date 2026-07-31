/**
 * Observer Command Center — the Digital Twin of the live automatic-mode run.
 *
 * Replaces the old `ObserverConsole`, which was wired to `useLab()` (the
 * manual/Laboratory-mode REST step API) and so showed nothing during an
 * automatic-mode session — the flagship demo mode, and the one every other
 * live panel in this app (ChannelPanel, SecurityBar, SocPage, the key funnel)
 * is already built on. This is built on the same `simulationStore` pipeline,
 * so it is actually live while Alice's run is in front of everyone else.
 *
 * Six content regions plus a replay footer, per the design brief. Every panel
 * reads through `useObserverSim`/`useObserverSnapshot` rather than `useSim`
 * directly, so pinning a replay cursor in the footer drives the whole grid at
 * once — not just the photon strip.
 */

import { useMemo, useState } from 'react'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { useSim, selectSessionId } from '@/store/useSimulation'
import { simulationStore } from '@/store/simulationStore'
import { reconstructSnapshotAt, type ObserverSnapshot } from './twin/reconstructAt'
import { ObserverSnapshotProvider } from './twin/ObserverSnapshotContext'
import { TwinHeaderBar } from './panels/TwinHeaderBar'
import { TwinTopology } from './panels/TwinTopology'
import { ObserverEventFeed } from './panels/ObserverEventFeed'
import { ObserverIntelligence } from './panels/ObserverIntelligence'
import { ObserverTimeline } from './panels/ObserverTimeline'
import { SecurityAnalytics } from './panels/SecurityAnalytics'
import { ObserverReplayControls } from './panels/ObserverReplayControls'

export default function ObserverCommandCenter() {
  const sessionId = useSim(selectSessionId)
  // `null` = following the live tail. A number pins the whole console to that
  // many landed photons ago.
  const [cursor, setCursor] = useState<number | null>(null)

  const snapshot: ObserverSnapshot | null = useMemo(() => {
    if (cursor === null) return null
    const live = simulationStore.getState()
    return reconstructSnapshotAt(live, simulationStore.records, cursor)
    // Recomputed whenever the cursor moves or the session changes; the live
    // store's own record array is read fresh each time rather than cached.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor, sessionId])

  return (
    <ObserverSnapshotProvider value={snapshot}>
      <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1.4fr)_minmax(220px,1fr)_minmax(220px,1fr)_auto] gap-3">
        <ErrorBoundary label="Session status">
          <TwinHeaderBar />
        </ErrorBoundary>

        <ErrorBoundary label="Quantum channel twin">
          <TwinTopology />
        </ErrorBoundary>

        <div className="grid min-h-0 grid-cols-1 gap-3 lg:grid-cols-2">
          <ErrorBoundary label="Event feed">
            <ObserverEventFeed />
          </ErrorBoundary>
          <ErrorBoundary label="Observer intelligence">
            <ObserverIntelligence />
          </ErrorBoundary>
        </div>

        <div className="grid min-h-0 grid-cols-1 gap-3 lg:grid-cols-2">
          <ErrorBoundary label="Timeline">
            <ObserverTimeline />
          </ErrorBoundary>
          <ErrorBoundary label="Security analytics">
            <SecurityAnalytics />
          </ErrorBoundary>
        </div>

        <ErrorBoundary label="Replay controls">
          <ObserverReplayControls cursor={cursor} onCursorChange={setCursor} />
        </ErrorBoundary>
      </div>
    </ObserverSnapshotProvider>
  )
}
