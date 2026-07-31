/**
 * Replay everything, not just the photon strip.
 *
 * `simulationStore.records` holds every photon the backend reported, in
 * transmission order, and the objects it holds are the same ones `flight`/
 * `landed` mutate — so a slice up to a cursor is exactly "the run as it stood
 * after that many photons landed." This slices that array and re-derives the
 * counters/QBER/attack state the same way the live store does, producing a
 * `SimState`-shaped snapshot that every existing selector (`useSim`,
 * `useProtocol`) already knows how to read — so scrubbing drives the whole
 * console through the same code paths the live tail uses, not a parallel one.
 */

import type { FlightPhoton, SimState } from '@/store/simulationStore'

export interface ObserverSnapshot {
  sim: SimState
  records: FlightPhoton[]
  /** Highest valid cursor — one less than the number of recorded photons. */
  maxCursor: number
}

export function reconstructSnapshotAt(
  live: SimState,
  allRecords: readonly FlightPhoton[],
  cursor: number,
): ObserverSnapshot {
  const maxCursor = Math.max(0, allRecords.length - 1)
  const clamped = Math.min(Math.max(0, cursor), maxCursor)
  const slice = allRecords.slice(0, clamped + 1)

  let intercepted = 0
  let measured = 0
  let matched = 0
  let mismatched = 0
  let sifted = 0
  let errors = 0
  let lost = 0

  for (const p of slice) {
    if (p.intercepted) intercepted++
    if (p.measured) measured++
    if (p.lost) lost++
    if (p.matched === true) {
      matched++
      if (!p.lost) {
        sifted++
        if (p.error) errors++
      }
    } else if (p.matched === false) {
      mismatched++
    }
  }

  const qber = sifted > 0 ? errors / sifted : 0
  const isFinalPoint = clamped >= maxCursor
  // The backend only ever hands over a summary once a run has actually
  // finished — reconstructing one for an earlier cursor would claim the
  // engine reached a verdict it hadn't, so only the live run's own finished
  // summary is ever reused, and only at the very last photon.
  const summary = isFinalPoint && live.status === 'finished' ? live.summary : null

  const active = live.attack.strategy !== 'none' && live.attack.strategy !== 'no_eve'
  const detected = active && qber > live.threshold

  const sim: SimState = {
    ...live,
    counters: {
      created: slice.length,
      sent: slice.length,
      intercepted,
      measured,
      matched,
      mismatched,
      sifted,
      errors,
      lost,
    },
    qber,
    // Slice the same running series the live chart draws rather than
    // re-deriving a second one — it is already ordered by sifted count.
    qberSeries: live.qberSeries.filter((point) => point.i <= sifted),
    attack: { ...live.attack, active, detected },
    summary,
    status: isFinalPoint ? live.status : 'running',
    landedCount: slice.length,
  }

  return { sim, records: slice, maxCursor }
}
