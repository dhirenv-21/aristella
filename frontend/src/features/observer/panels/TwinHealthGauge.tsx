/**
 * Quantum Twin Health — a circular gauge in the same hand-rolled SVG +
 * Framer-Motion idiom as `features/soc/MetricTile.tsx`'s `QberGauge`, not a D3
 * chart. D3 is reserved for the four Observer Intelligence graphs; a simple
 * radial gauge keeps the console from carrying two competing gauge styles.
 */

import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import type { TwinHealth } from '../twin/health'

const TONE = {
  nominal: { ring: 'stroke-nominal', text: 'text-nominal', glow: 'rgba(16,185,129,0.7)' },
  guarded: { ring: 'stroke-guarded', text: 'text-guarded', glow: 'rgba(59,130,246,0.7)' },
  elevated: { ring: 'stroke-elevated', text: 'text-elevated', glow: 'rgba(245,158,11,0.7)' },
  critical: { ring: 'stroke-critical', text: 'text-critical', glow: 'rgba(239,68,68,0.7)' },
} as const

export function TwinHealthGauge({
  health,
  size = 132,
  className,
}: {
  health: TwinHealth
  size?: number
  className?: string
}) {
  const stroke = Math.max(5, Math.round(size * 0.068))
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const arc = 0.75
  const ratio = Math.min(1, Math.max(0, health.score / 100))
  const tone = TONE[health.tone]
  const compact = size < 100
  const scoreSize = Math.max(13, Math.round(size * 0.2))
  const unitSize = Math.max(8, Math.round(size * 0.1))
  const labelSize = Math.max(6.5, Math.round(size * 0.068))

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
          className={tone.ring}
          strokeLinecap="round"
          initial={false}
          animate={{ strokeDasharray: `${circumference * arc * ratio} ${circumference}` }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          style={{
            filter: health.tone === 'critical' ? `drop-shadow(0 0 8px ${tone.glow})` : undefined,
          }}
        />
      </svg>

      <div className="absolute flex flex-col items-center">
        <span
          className={cn('tabular leading-none font-semibold tracking-tight', tone.text)}
          style={{ fontSize: scoreSize }}
        >
          {health.score}
          <span style={{ fontSize: unitSize }}>%</span>
        </span>
        {!compact && (
          <span className="mt-1 text-[9px] tracking-[0.12em] text-ink-faint uppercase">
            Twin Health
          </span>
        )}
        <span
          className={cn('tabular mt-1 truncate', tone.text)}
          style={{ fontSize: labelSize, maxWidth: size - 8 }}
        >
          {health.label}
        </span>
      </div>
    </div>
  )
}
