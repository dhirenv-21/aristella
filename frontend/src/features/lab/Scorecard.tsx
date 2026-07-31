import { motion } from 'framer-motion'
import { Award, Check, Minus, X } from 'lucide-react'
import { Eyebrow } from '@/components/ui/panel'
import { cn } from '@/lib/utils'
import { useLab } from './LabContext'
import { useMode } from './ModeContext'
import type { LabView } from '@/types'

interface Criterion {
  label: string
  detail: string
  /** 0–1. `null` when the run never reached the point where it could be judged. */
  score: number | null
  weight: number
}

/**
 * Grade a completed run.
 *
 * The scoring rewards the judgements a person actually makes, not luck. Basis
 * agreement is close to 50% however carefully you choose, because Bob is
 * guessing — so it is scored against *how close to the expected 50%* the run
 * landed, not against how high it went. Marking someone down for an unlucky
 * sift would teach the wrong lesson entirely.
 */
function grade(view: LabView): Criterion[] {
  const photons = view.photons.length
  const sifted = view.sifted_indices.length
  const sampled = view.sample_indices.length
  const qber = view.qber
  const threshold = view.params.qber_threshold
  const compromised = qber !== null && qber > threshold
  const reached = (stage: string) => view.stages.indexOf(stage as never) <= view.stage_index

  // How close the sift landed to the theoretical half. 1.0 at exactly 50%.
  const siftRate = photons ? sifted / photons : 0
  const siftScore = photons ? Math.max(0, 1 - Math.abs(siftRate - 0.5) * 2.5) : null

  // A sample big enough that a full intercept-resend attack could not hide.
  const blindSpot = 0.75 ** sampled
  const sampleScore = sampled ? Math.max(0, 1 - blindSpot * 2) : null

  // Did they do the right thing with the evidence they had?
  let decisionScore: number | null = null
  if (qber !== null) {
    const distilled = reached('key_ready')
    // Refusing a compromised channel, or proceeding with a clean one, is right.
    decisionScore = compromised ? (distilled ? 0 : 1) : distilled ? 1 : 0.4
  }

  const keyScore =
    view.key_length > 0 ? Math.min(1, view.key_length / Math.max(1, photons * 0.25)) : null

  return [
    {
      label: 'Basis agreement',
      detail: `${sifted} of ${photons} photons survived sifting (${(siftRate * 100).toFixed(0)}%, theory 50%)`,
      score: siftScore,
      weight: 1,
    },
    {
      label: 'Sample size',
      detail: sampled
        ? `${sampled} bits checked — an eavesdropper reading everything escapes ${(blindSpot * 100).toFixed(0)}% of the time`
        : 'No sample was taken',
      score: sampleScore,
      weight: 2,
    },
    {
      label: 'Security decision',
      detail:
        qber === null
          ? 'The channel was never checked'
          : compromised
            ? reached('key_ready')
              ? 'A key was distilled from a channel over threshold'
              : 'Correctly refused a compromised channel'
            : reached('key_ready')
              ? 'Correctly accepted a clean channel'
              : 'A clean channel was abandoned',
      score: decisionScore,
      weight: 3,
    },
    {
      label: 'Key yield',
      detail: view.key_length
        ? `${view.key_length} secret bits from ${photons} photons`
        : 'No key was produced',
      score: keyScore,
      weight: 1,
    },
  ]
}

export function Scorecard() {
  const { view } = useLab()
  const { scored } = useMode()

  if (!scored || !view) return null
  // Only worth showing once the run has produced something to judge.
  if (view.stage_index < view.stages.indexOf('sampled' as never)) return null

  const criteria = grade(view)
  const judged = criteria.filter((c) => c.score !== null)
  const total = judged.reduce((sum, c) => sum + (c.score ?? 0) * c.weight, 0)
  const possible = judged.reduce((sum, c) => sum + c.weight, 0)
  const percent = possible ? Math.round((total / possible) * 100) : 0

  const band =
    percent >= 85
      ? { label: 'Excellent', tone: 'text-nominal' }
      : percent >= 65
        ? { label: 'Solid', tone: 'text-quantum-bright' }
        : percent >= 40
          ? { label: 'Shaky', tone: 'text-elevated' }
          : { label: 'Unsafe', tone: 'text-critical' }

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="glass rounded-2xl p-5"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <Eyebrow className="flex items-center gap-1.5">
            <Award className="size-3" />
            Challenge result
          </Eyebrow>
          <p className={cn('mt-1 text-[28px] font-semibold tracking-tight', band.tone)}>
            {percent}%
          </p>
          <p className={cn('text-[12px] font-semibold', band.tone)}>{band.label}</p>
        </div>
      </div>

      <div className="mt-4 space-y-2.5">
        {criteria.map((criterion) => {
          const pass = criterion.score === null ? null : criterion.score >= 0.7
          return (
            <div key={criterion.label} className="flex items-start gap-2.5">
              <span
                className={cn(
                  'mt-0.5 grid size-4 shrink-0 place-items-center rounded-full',
                  pass === null
                    ? 'bg-ink/10 text-ink-faint'
                    : pass
                      ? 'bg-nominal/15 text-nominal'
                      : 'bg-critical/15 text-critical',
                )}
              >
                {pass === null ? (
                  <Minus className="size-2.5" />
                ) : pass ? (
                  <Check className="size-2.5" />
                ) : (
                  <X className="size-2.5" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-[12px] font-medium text-ink">{criterion.label}</p>
                  <span className="tabular shrink-0 text-[11px] text-ink-mute">
                    {criterion.score === null
                      ? 'not reached'
                      : `${Math.round(criterion.score * 100)}%`}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-ink-mute">
                  {criterion.detail}
                </p>
              </div>
            </div>
          )
        })}
      </div>

      <p className="mt-4 border-t border-ink/8 pt-3 text-[11px] leading-relaxed text-ink-faint">
        Sifting is scored against the expected 50%, not against how high it went
        — Bob is guessing, so a lucky run is not a better one. The security
        decision carries the most weight, because it is the only part of BB84
        where being wrong actually costs you the message.
      </p>
    </motion.section>
  )
}
