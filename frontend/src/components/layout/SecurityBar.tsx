import { motion } from 'framer-motion'
import {
  Activity,
  KeyRound,
  Lock,
  Network,
  Radio,
  ShieldCheck,
  ShieldX,
} from 'lucide-react'
import {
  useSim,
  shallow,
  selectAuth,
  selectKey,
  selectQber,
  selectSummary,
  selectThreshold,
  selectThreat,
} from '@/store/useSimulation'
import { Eyebrow } from '@/components/ui/panel'
import { cn, pct } from '@/lib/utils'
import type { ThreatLevel } from '@/types'

const THREAT_COLORS: Record<ThreatLevel, { bg: string; border: string; text: string; glow: string }> = {
  nominal: {
    bg: 'bg-nominal/5',
    border: 'border-nominal/20',
    text: 'text-nominal',
    glow: '',
  },
  guarded: {
    bg: 'bg-guarded/5',
    border: 'border-guarded/20',
    text: 'text-guarded',
    glow: '',
  },
  elevated: {
    bg: 'bg-elevated/8',
    border: 'border-elevated/25',
    text: 'text-elevated',
    glow: 'shadow-[0_0_20px_-6px_var(--color-elevated)]',
  },
  critical: {
    bg: 'bg-critical/8',
    border: 'border-critical/25',
    text: 'text-critical',
    glow: 'shadow-[0_0_24px_-6px_var(--color-critical)]',
  },
}

export function SecurityBar() {
  const qber = useSim(selectQber)
  const threshold = useSim(selectThreshold)
  const threat = useSim(selectThreat)
  const auth = useSim(selectAuth, shallow)
  const key = useSim(selectKey, shallow)
  const summary = useSim(selectSummary)

  const colors = THREAT_COLORS[threat]
  const integrity = summary ? summary.channel_integrity : 1
  const isSecure = summary ? summary.secure : null
  const aborted = summary?.aborted ?? null

  return (
    <div
      className={cn(
        'relative flex shrink-0 items-stretch gap-px border-y transition-colors duration-500',
        colors.border,
        colors.bg,
        colors.glow,
      )}
    >
      {/* Animated scan line for critical state */}
      {threat === 'critical' && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute inset-x-0 h-px bg-gradient-to-r from-transparent via-critical/40 to-transparent animate-[scan-line_4s_linear_infinite]" />
        </div>
      )}

      <SecurityMetric label="Channel Status" className="min-w-[100px]">
        <span
          className={cn(
            'font-display text-[15px] font-bold uppercase tracking-wide transition-colors duration-500',
            colors.text,
          )}
        >
          {threat}
        </span>
      </SecurityMetric>

      <Divider />

      <SecurityMetric label="Channel Integrity">
        <div className="flex items-center gap-2">
          <span className="font-display text-[14px] font-semibold tabular text-ink">
            {pct(integrity, 1)}
          </span>
          <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-ink/8 sm:block">
            <motion.div
              className={cn(
                'h-full rounded-full',
                integrity > 0.8
                  ? 'bg-nominal'
                  : integrity > 0.5
                    ? 'bg-elevated'
                    : 'bg-critical',
              )}
              initial={false}
              animate={{ width: `${integrity * 100}%` }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>
        </div>
      </SecurityMetric>

      <Divider />

      <SecurityMetric label="QBER">
        <div className="flex items-baseline gap-1">
          <span
            className={cn(
              'font-display text-[14px] font-semibold tabular',
              qber > threshold ? 'text-critical' : qber > threshold * 0.6 ? 'text-elevated' : 'text-ink',
            )}
          >
            {pct(qber, 2)}
          </span>
          <span className="text-[9px] text-ink-faint">/ {pct(threshold, 1)}</span>
        </div>
      </SecurityMetric>

      <Divider />

      <SecurityMetric label="Authentication">
        <div className="flex items-center gap-1.5">
          {auth.status === 'verified' ? (
            <>
              <ShieldCheck className="size-3.5 text-nominal" />
              <span className="text-[12px] font-medium text-nominal">Verified</span>
            </>
          ) : auth.status === 'failed' ? (
            <>
              <ShieldX className="size-3.5 text-critical" />
              <span className="text-[12px] font-medium text-critical">FAILED</span>
            </>
          ) : (
            <>
              <Radio className="size-3.5 text-ink-faint" />
              <span className="text-[12px] text-ink-mute">Pending</span>
            </>
          )}
        </div>
      </SecurityMetric>

      <Divider />

      <SecurityMetric label="Eve Info">
        <div className="flex items-center gap-2">
          <Network className={cn('size-3', key.eveInfo > 0.1 ? 'text-critical' : 'text-ink-mute')} />
          <span
            className={cn(
              'font-display text-[14px] font-semibold tabular',
              key.eveInfo > 0.2 ? 'text-critical' : key.eveInfo > 0.05 ? 'text-elevated' : 'text-ink',
            )}
          >
            {pct(key.eveInfo, 1)}
          </span>
        </div>
      </SecurityMetric>

      <Divider />

      <SecurityMetric label="Secure Key">
        <div className="flex items-baseline gap-1">
          <KeyRound
            className={cn('size-3', key.length > 0 ? 'text-quantum' : 'text-ink-faint')}
          />
          <span className="font-display text-[14px] font-semibold tabular text-ink">
            {key.length > 0 ? key.length.toLocaleString() : '—'}
          </span>
          {key.length > 0 && (
            <span className="text-[9px] text-ink-faint">bits</span>
          )}
        </div>
      </SecurityMetric>

      <Divider />

      <SecurityMetric label="Verdict" className="min-w-[110px]">
        {isSecure === null ? (
          <span className="flex items-center gap-1.5 text-[12px] text-ink-mute">
            <Lock className="size-3" />
            Awaiting
          </span>
        ) : isSecure ? (
          <motion.span
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="flex items-center gap-1.5 font-display text-[13px] font-bold tracking-wide text-nominal uppercase"
          >
            <ShieldCheck className="size-3.5" />
            Secure
          </motion.span>
        ) : (
          <motion.span
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="flex items-center gap-1.5 font-display text-[13px] font-bold tracking-wide text-critical uppercase"
          >
            <Activity className="size-3.5" />
            {aborted ? 'Aborted' : 'Compromised'}
          </motion.span>
        )}
      </SecurityMetric>
    </div>
  )
}

/* ── Metric slot ─────────────────────────────────────────────────── */

function SecurityMetric({
  label,
  children,
  className,
}: {
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-1 flex-col justify-center px-3 py-1.5', className)}>
      <Eyebrow className="mb-0.5 text-[8px]">{label}</Eyebrow>
      {children}
    </div>
  )
}

function Divider() {
  return <div className="w-px self-stretch bg-ink/6" />
}
