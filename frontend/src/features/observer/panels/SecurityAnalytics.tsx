/**
 * Region 6 — Security Analytics.
 *
 * Composes the Quantum Twin Health detail, the live prediction card, the
 * photon-statistics counters and the rule-based AI commentary into one
 * scrollable column.
 */

import { Eyebrow } from '@/components/ui/panel'
import { computeTwinHealth } from '../twin/health'
import { useObserverSim } from '../twin/useObserverSim'
import { TwinHealthGauge } from './TwinHealthGauge'
import { PredictionCard } from './PredictionCard'
import { LivePhotonStats } from './LivePhotonStats'
import { AiCommentary } from './AiCommentary'

export function SecurityAnalytics() {
  const health = useObserverSim(computeTwinHealth)

  return (
    <section className="glass flex min-h-0 flex-col overflow-hidden rounded-2xl">
      <div className="flex shrink-0 items-center gap-2 border-b border-ink/6 px-4 py-2">
        <Eyebrow>Security analytics</Eyebrow>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        <div className="flex items-center gap-4 rounded-xl border border-ink/8 bg-ink/[0.02] p-3.5">
          <TwinHealthGauge health={health} size={104} />
          <p className="text-[11px] leading-relaxed text-ink-soft">
            Composite of QBER against threshold, classical authentication,
            whether an attack is armed, and secure key rate. Snaps to the
            backend's own <span className="text-ink">channel_integrity</span>{' '}
            the moment a run finishes.
          </p>
        </div>
        <PredictionCard />
        <LivePhotonStats />
        <AiCommentary />
      </div>
    </section>
  )
}
