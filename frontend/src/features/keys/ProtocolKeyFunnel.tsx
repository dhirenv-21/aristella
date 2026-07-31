import { motion } from 'framer-motion'
import { ChevronDown } from 'lucide-react'
import { Tooltip } from '@/components/ui/controls'
import { cn, pct } from '@/lib/utils'
import { useProtocol, shallow, selectKeyStages } from '@/store/useProtocol'
import { useSim, selectKey, shallow as simShallow } from '@/store/useSimulation'

interface Stage {
  id: string
  label: string
  detail: string
  value: number
  accent: string
  bar: string
}

/**
 * The six-stage key funnel.
 *
 * Each bar is measured against the raw bit count, so the collapse from raw
 * transmission to usable secret is drawn to scale rather than stylised. The
 * attrition percentage between stages is the point of the whole visual.
 */
export function ProtocolKeyFunnel({ className }: { className?: string }) {
  const k = useProtocol(selectKeyStages, shallow)
  const key = useSim(selectKey, simShallow)

  const stages: Stage[] = [
    {
      id: 'raw',
      label: 'Raw Bits',
      detail: 'Every random bit Alice encoded and transmitted as a polarised photon.',
      value: k.raw,
      accent: 'text-alice',
      bar: 'from-alice/80 to-alice/30',
    },
    {
      id: 'matched',
      label: 'Basis Match',
      detail:
        'Positions where Alice and Bob independently chose the same basis. Around half, by chance.',
      value: k.matched,
      accent: 'text-photon',
      bar: 'from-photon/80 to-photon/30',
    },
    {
      id: 'sifted',
      label: 'Sifted Key',
      detail: 'The bits kept after discarding every basis mismatch.',
      value: k.sifted,
      accent: 'text-guarded',
      bar: 'from-guarded/80 to-guarded/30',
    },
    {
      id: 'corrected',
      label: 'Error Correction',
      detail:
        'A random sample is sacrificed publicly to measure QBER, then remaining errors are reconciled — both cost bits.',
      value: k.corrected,
      accent: 'text-quantum-bright',
      bar: 'from-quantum/80 to-quantum/30',
    },
    {
      id: 'amplified',
      label: 'Privacy Amplification',
      detail:
        'The key is hashed down by exactly the amount Eve could know, removing her information.',
      value: k.amplified,
      accent: 'text-entangle',
      bar: 'from-entangle/80 to-entangle/30',
    },
    {
      id: 'final',
      label: 'Final Secret Key',
      detail: 'What Alice and Bob can actually encrypt with.',
      value: k.final,
      accent: k.final > 0 ? 'text-nominal' : 'text-critical',
      bar:
        k.final > 0
          ? 'from-nominal/80 to-nominal/30'
          : 'from-critical/70 to-critical/25',
    },
  ]

  const denominator = Math.max(1, k.raw)

  return (
    <div className={cn('flex flex-col gap-1 p-1', className)}>
      {stages.map((stage, i) => {
        const ratio = stage.value / denominator
        const previous = i === 0 ? stage.value : (stages[i - 1] as Stage).value
        const attrition = previous > 0 ? 1 - stage.value / previous : 0

        return (
          <div key={stage.id}>
            <Tooltip content={stage.detail}>
              <div className="group cursor-help rounded-lg px-2 py-1.5 transition-colors hover:bg-ink/[0.03]">
                <div className="mb-1.5 flex items-baseline justify-between gap-3">
                  <span className="text-[11.5px] font-medium text-ink-soft">
                    {stage.label}
                  </span>
                  <span className="flex items-baseline gap-2">
                    {i > 0 && attrition > 0.001 && (
                      <span className="tabular text-[9.5px] text-ink-faint">
                        −{(attrition * 100).toFixed(0)}%
                      </span>
                    )}
                    <span
                      className={cn(
                        'tabular text-[15px] font-semibold tracking-tight',
                        stage.accent,
                      )}
                    >
                      {stage.value.toLocaleString()}
                    </span>
                  </span>
                </div>

                <div className="h-2.5 overflow-hidden rounded-full bg-ink/[0.06]">
                  <motion.div
                    className={cn('h-full rounded-full bg-gradient-to-r', stage.bar)}
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min(100, ratio * 100)}%` }}
                    transition={{
                      duration: 0.7,
                      ease: [0.16, 1, 0.3, 1],
                      delay: i * 0.07,
                    }}
                  />
                </div>
              </div>
            </Tooltip>

            {/* Flow arrow between stages */}
            {i < stages.length - 1 && (
              <div className="flex justify-center py-0.5">
                <ChevronDown className="size-3 text-ink-faint/60" />
              </div>
            )}
          </div>
        )
      })}

      <div className="mt-2 grid grid-cols-2 gap-2 border-t border-ink/8 pt-3">
        <Readout
          label="Eve information"
          value={pct(key.eveInfo, 1)}
          tone={
            key.eveInfo > 0.2
              ? 'text-critical'
              : key.eveInfo > 0.05
                ? 'text-elevated'
                : 'text-ink-soft'
          }
          hint="Upper bound on the key fraction the adversary could hold. Privacy amplification removes exactly this much."
        />
        <Readout
          label="Correction leak"
          value={pct(key.leak, 1)}
          tone="text-ink-soft"
          hint="Bits revealed on the public channel during reconciliation — 1.16 × h₂(QBER)."
        />
      </div>
    </div>
  )
}

function Readout({
  label,
  value,
  tone,
  hint,
}: {
  label: string
  value: string
  tone: string
  hint: string
}) {
  return (
    <Tooltip content={hint}>
      <div className="cursor-help rounded-lg border border-ink/8 bg-ink/[0.02] px-2.5 py-2">
        <p className="text-[9px] tracking-wide text-ink-faint uppercase">{label}</p>
        <p className={cn('tabular mt-0.5 text-[13px] font-semibold', tone)}>{value}</p>
      </div>
    </Tooltip>
  )
}
