/**
 * Region 2 — Live Quantum Channel Digital Twin.
 *
 * The canvas photon stream already exists (`ChannelPanel` + `PhotonStream`)
 * with live animation, hover-inspection photon metadata, the Eve node, and
 * threat-tinted fibre — Observer is the omniscient role, so mounting it here
 * unmodified already gives full reveal (see `ChannelPanel`'s `omniscient`
 * branch). Rebuilding that canvas would only risk a second, subtly different
 * photon renderer. This wraps it with the extra chips the brief asks for:
 * Trust Score and round-trip Latency.
 *
 * The canvas itself always plays the live bench — `flight`/`landed` are
 * transient rendering arrays, not the authoritative record the replay cursor
 * reconstructs, so pinning a replay position moves every *numeric* panel in
 * this console but leaves the animated topology showing the live feed. The
 * chip row still reflects the pinned point, and says so.
 */

import { Gauge, Radio, Users } from 'lucide-react'
import { ChannelPanel } from '@/features/channel/ChannelPanel'
import { Eyebrow } from '@/components/ui/panel'
import { cn } from '@/lib/utils'
import { selectLatency } from '@/store/useSimulation'
import { useObserverSim } from '../twin/useObserverSim'
import { useObserverSnapshot } from '../twin/ObserverSnapshotContext'
import { computeTwinHealth } from '../twin/health'

export function TwinTopology() {
  const health = useObserverSim(computeTwinHealth)
  const latencyMs = useObserverSim(selectLatency)
  const pinned = useObserverSnapshot()

  return (
    <section className="glass flex min-h-0 flex-col overflow-hidden rounded-2xl">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-ink/6 px-4 py-2">
        <div>
          <Eyebrow>Digital twin topology</Eyebrow>
          <h2 className="text-[13px] font-semibold tracking-tight text-ink">Digital Twin</h2>
          {/* Honest about the source: this is the live BB84 physics engine
              (backend/app/quantum/bb84.py), not IBM hardware — there's a
              separate, unwired ibm_hardware.py module for optional real
              calibration data, but it needs IQP_API_TOKEN/IQP_INSTANCE that
              aren't configured here, and it isn't part of this data path. */}
          <p className="text-[9.5px] text-ink-faint">
            Live BB84 physics simulation — QuantumSolve engine, not IBM hardware
          </p>
        </div>
        <div className="flex items-center gap-4 text-[10px] text-ink-mute">
          <span className="flex items-center gap-1.5">
            <Gauge className="size-3 text-quantum" />
            Trust{' '}
            <span
              className={cn(
                'tabular font-semibold',
                health.tone === 'critical'
                  ? 'text-critical'
                  : health.tone === 'elevated'
                    ? 'text-elevated'
                    : 'text-nominal',
              )}
            >
              {health.score}%
            </span>
          </span>
          <span className="flex items-center gap-1.5">
            <Radio className="size-3 text-blue" />
            Latency{' '}
            <span className="tabular font-semibold text-ink">
              {latencyMs === null ? '—' : `${Math.round(latencyMs)} ms`}
            </span>
          </span>
          {pinned && (
            <span className="flex items-center gap-1.5 text-elevated">
              <Users className="size-3" />
              replaying — topology shows live feed
            </span>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <ChannelPanel />
      </div>
    </section>
  )
}
