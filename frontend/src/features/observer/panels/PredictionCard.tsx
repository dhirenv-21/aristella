/**
 * Section 4 — Digital Twin Prediction.
 *
 * Live extrapolation of where the run is heading, before it finishes — see
 * `twin/predict.ts` for exactly what's projected vs. authoritative.
 */

import { TrendingUp } from 'lucide-react'
import { Eyebrow } from '@/components/ui/panel'
import { Badge } from '@/components/ui/badge'
import { cn, pct } from '@/lib/utils'
import { computeLivePrediction } from '../twin/predict'
import { useObserverSim } from '../twin/useObserverSim'

export function PredictionCard() {
  const prediction = useObserverSim(computeLivePrediction)

  const verdictTone =
    prediction.predictedVerdict === 'Likely secure'
      ? 'nominal'
      : prediction.predictedVerdict === 'Watch authentication'
        ? 'elevated'
        : 'critical'

  return (
    <div className="rounded-xl border border-ink/8 bg-ink/[0.02] p-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <TrendingUp className="size-3.5 text-quantum" />
          <Eyebrow>Predicted outcome</Eyebrow>
        </div>
        {prediction.estimated && (
          <span className="text-[9px] tracking-wide text-ink-faint uppercase">estimated</span>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <Stat label="Predicted QBER" value={pct(prediction.predictedQber, 2)} />
        <Stat label="Predicted key length" value={prediction.predictedKeyLength.toLocaleString()} />
        <Stat label="Predicted trust score" value={`${prediction.predictedTrust.score}%`} />
        <div className="rounded-lg border border-ink/8 bg-ink/[0.02] px-2.5 py-2">
          <p className="text-[9px] tracking-wide text-ink-faint uppercase">Verdict</p>
          <Badge tone={verdictTone} className="mt-1">
            {prediction.predictedVerdict}
          </Badge>
        </div>
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-ink/8 bg-ink/[0.02] px-2.5 py-2">
      <p className="text-[9px] tracking-wide text-ink-faint uppercase">{label}</p>
      <p className={cn('tabular mt-0.5 text-[14px] font-semibold text-ink')}>{value}</p>
    </div>
  )
}
