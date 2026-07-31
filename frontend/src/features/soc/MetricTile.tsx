import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Tooltip } from '@/components/ui/controls'
import { cn } from '@/lib/utils'

export type Tone = 'nominal' | 'guarded' | 'elevated' | 'critical' | 'neutral' | 'quantum'

const TONE = {
  nominal: { text: 'text-nominal', bar: 'bg-nominal', ring: 'stroke-nominal', glow: 'shadow-[0_0_24px_-14px_rgba(16,185,129,0.45)]' },
  guarded: { text: 'text-guarded', bar: 'bg-guarded', ring: 'stroke-guarded', glow: 'shadow-[0_0_24px_-14px_rgba(59,130,246,0.45)]' },
  elevated: { text: 'text-elevated', bar: 'bg-elevated', ring: 'stroke-elevated', glow: 'shadow-[0_0_24px_-14px_rgba(245,158,11,0.45)]' },
  critical: { text: 'text-critical', bar: 'bg-critical', ring: 'stroke-critical', glow: 'shadow-[0_0_24px_-12px_rgba(239,68,68,0.45)]' },
  neutral: { text: 'text-ink-soft', bar: 'bg-ink/30', ring: 'stroke-ink/30', glow: '' },
  quantum: { text: 'text-quantum-bright', bar: 'bg-quantum', ring: 'stroke-quantum', glow: 'shadow-[0_0_24px_-14px_rgba(59,130,246,0.45)]' },
} as const

interface Props {
  label: string
  value: string
  unit?: string
  hint?: string
  tone?: Tone
  icon?: ReactNode
  /** 0..1 — renders the fill bar under the value. */
  progress?: number
  footnote?: ReactNode
  alarm?: boolean
  className?: string
}

export function MetricTile({
  label,
  value,
  unit,
  hint,
  tone = 'neutral',
  icon,
  progress,
  footnote,
  alarm,
  className,
}: Props) {
  const t = TONE[tone]

  return (
    <Tooltip content={hint ?? ''}>
      <div
        className={cn(
          'glass relative overflow-hidden rounded-xl px-4 py-3.5 transition-shadow duration-500',
          alarm && t.glow,
          hint && 'cursor-help',
          className,
        )}
      >
        {alarm && (
          <span
            className={cn(
              'absolute inset-x-0 top-0 h-px opacity-80',
              t.bar,
              'animate-[blink_1.6s_steps(2,start)_infinite]',
            )}
          />
        )}

        <div className="flex items-center gap-2">
          {icon && <span className={cn('shrink-0', t.text)}>{icon}</span>}
          <span className="truncate text-[10px] font-medium tracking-[0.1em] text-ink-faint uppercase">
            {label}
          </span>
        </div>

        <div className="mt-1.5 flex items-baseline gap-1">
          <motion.span
            key={value}
            initial={{ opacity: 0.4, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className={cn('tabular text-[22px] leading-none font-semibold tracking-tight', t.text)}
          >
            {value}
          </motion.span>
          {unit && <span className="text-[11px] text-ink-faint">{unit}</span>}
        </div>

        {progress !== undefined && (
          <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-ink/[0.07]">
            <motion.div
              className={cn('h-full rounded-full', t.bar)}
              initial={{ width: 0 }}
              animate={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>
        )}

        {footnote && (
          <p className="mt-2 text-[10px] leading-snug text-ink-faint">{footnote}</p>
        )}
      </div>
    </Tooltip>
  )
}

/**
 * Circular QBER gauge. The threshold arc is drawn in place so the reading is
 * always interpreted against the abort bound, not in isolation.
 */
export function QberGauge({
  qber,
  threshold,
  className,
}: {
  qber: number
  threshold: number
  className?: string
}) {
  const max = Math.max(0.3, threshold * 2)
  const ratio = Math.min(1, qber / max)
  const thresholdRatio = Math.min(1, threshold / max)
  const size = 132
  const stroke = 9
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  // Three-quarter dial, rotated so the gap sits at the bottom.
  const arc = 0.75
  const over = qber > threshold
  const tone = over ? 'critical' : qber > threshold * 0.6 ? 'elevated' : 'nominal'

  return (
    <div className={cn('relative grid place-items-center', className)}>
      <svg width={size} height={size} className="-rotate-[225deg]">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-ink/8"
          strokeDasharray={`${circumference * arc} ${circumference}`}
          strokeLinecap="round"
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className={TONE[tone].ring}
          strokeLinecap="round"
          initial={{ strokeDasharray: `0 ${circumference}` }}
          animate={{
            strokeDasharray: `${circumference * arc * ratio} ${circumference}`,
          }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          style={{ filter: over ? 'drop-shadow(0 0 8px rgba(239,68,68,0.7))' : undefined }}
        />
        {/* Abort threshold tick */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke + 4}
          className="stroke-elevated/70"
          strokeDasharray={`2 ${circumference}`}
          strokeDashoffset={-circumference * arc * thresholdRatio}
        />
      </svg>

      <div className="absolute flex flex-col items-center">
        <span
          className={cn(
            'tabular text-[26px] leading-none font-semibold tracking-tight',
            TONE[tone].text,
          )}
        >
          {(qber * 100).toFixed(2)}
          <span className="text-[13px]">%</span>
        </span>
        <span className="mt-1 text-[9px] tracking-[0.12em] text-ink-faint uppercase">
          QBER
        </span>
        <span className="tabular mt-1.5 text-[9.5px] text-ink-faint">
          abort at {(threshold * 100).toFixed(1)}%
        </span>
      </div>
    </div>
  )
}
