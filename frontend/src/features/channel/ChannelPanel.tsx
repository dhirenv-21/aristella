import { Waves, Activity, Zap, Radio } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { PhotonStream } from '@/features/channel/PhotonStream'
import {
  useSim,
  selectAttack,
  selectCounters,
  selectSpeed,
  selectStatus,
  selectThreat,
  selectProgress,
  shallow,
} from '@/store/useSimulation'
import { useAuth } from '@/store/AuthContext'
import { cn } from '@/lib/utils'
import type { ThreatLevel } from '@/types'
import { motion } from 'framer-motion'

const GLOW: Record<ThreatLevel, string> = {
  nominal: 'shadow-[inset_0_0_24px_-20px_var(--color-quantum)]',
  guarded: 'shadow-[inset_0_0_24px_-20px_var(--color-guarded)]',
  elevated: 'shadow-[inset_0_0_24px_-18px_var(--color-elevated)]',
  critical: 'shadow-[inset_0_0_24px_-16px_var(--color-critical)]',
}

const BORDER: Record<ThreatLevel, string> = {
  nominal: 'border-quantum/15',
  guarded: 'border-guarded/20',
  elevated: 'border-elevated/25',
  critical: 'border-critical/30',
}

export function ChannelPanel() {
  const status = useSim(selectStatus)
  const speed = useSim(selectSpeed)
  const threat = useSim(selectThreat)
  const counters = useSim(selectCounters)
  const attack = useSim(selectAttack, shallow)
  const progress = useSim(selectProgress)
  const { user } = useAuth()

  // Eve is only physically visible on the bench to herself and to the
  // observer who watches every hand. Alice and Bob must not be able to see
  // her presence directly — they can only learn about it the way the real
  // protocol lets them: once QBER actually crosses the abort threshold
  // (`attack.detected`). Wiring the node to `attack.active` instead would let
  // Alice/Bob see "EVE" on the fibre for every attack, including the ones
  // the app itself describes as invisible to QBER (beam-splitting, PNS).
  const omniscient = user?.role === 'eve' || user?.role === 'observer'
  const eveVisible = omniscient ? attack.active : attack.detected

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* ── Channel header ──────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-3 border-b border-ink/6 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="grid size-6 shrink-0 place-items-center rounded-md border border-blue/25 bg-blue/8 text-blue">
            <Waves className="size-3.5" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate font-display text-[12.5px] font-medium tracking-tight whitespace-nowrap text-ink">
              Quantum Channel
            </h2>
            <p className="truncate text-[9.5px] whitespace-nowrap text-ink-faint">
              BB84 · single-mode fibre
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <span className="tabular hidden items-center gap-3 text-[10px] whitespace-nowrap text-ink-mute lg:flex">
            <span className="flex items-center gap-1.5">
              <Zap className="size-2.5 text-blue" />
              {counters.sent}
              <span className="text-ink-faint">sent</span>
            </span>
            <span className="flex items-center gap-1.5">
              <Radio className="size-2.5 text-green" />
              {counters.measured}
              <span className="text-ink-faint">measured</span>
            </span>
            <span className="flex items-center gap-1.5">
              <Activity className="size-2.5 text-ink-faint" />
              {counters.sifted}
              <span className="text-ink-faint">sifted</span>
            </span>
          </span>
          <Badge
            tone={status === 'running' ? 'quantum' : 'neutral'}
            dot
            pulse={status === 'running'}
          >
            {status === 'running'
              ? 'Active'
              : status === 'finished'
                ? 'Standby'
                : status === 'paused'
                  ? 'Held'
                  : 'Idle'}
          </Badge>
        </div>
      </div>

      {/* ── Photon stream (the hero) ────────────────────────────── */}
      <motion.div
        animate={status !== 'idle' ? { borderColor: ['rgba(59,130,246,0.1)', 'rgba(59,130,246,0.25)', 'rgba(59,130,246,0.1)'] } : {}}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
        className={cn(
          'relative min-h-0 flex-1 overflow-hidden transition-shadow duration-700',
          GLOW[threat],
          'border-x',
          status === 'idle' && BORDER[threat],
        )}
      >
        {/* The endpoints are labelled on the canvas itself, alongside their
            apertures — a second set of chips here only repeated them. Eve is
            the exception: her presence is an alarm, so it is stated in the
            chrome rather than left to a canvas glyph. */}
        {attack.detected && (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col items-center justify-center pt-3 gap-1">
            <span className="animate-[breathe_4s_ease-in-out_infinite] rounded-md border border-red/50 bg-red/20 px-3 py-1 text-[10px] font-bold tracking-[0.12em] text-red uppercase backdrop-blur-md shadow-[0_0_15px_rgba(239,68,68,0.4)]">
              Eve intercepting
            </span>
            <span className="text-[10px] text-red-100 font-medium bg-red/30 px-2 py-0.5 rounded backdrop-blur-sm">
              {attack.label} Attack
            </span>
          </div>
        )}

        <ErrorBoundary label="Photon stream">
          <PhotonStream
            className="h-full w-full"
            eveActive={eveVisible}
            speed={speed}
          />
        </ErrorBoundary>
      </motion.div>

      {/* ── Channel stats bar ───────────────────────────────────── */}
      <div className="flex items-center justify-between border-t border-ink/6 px-4 py-1.5">
        <div className="flex items-center gap-4 text-[9px] tabular text-ink-faint">
          <span className="flex items-center gap-1 font-medium text-ink-mute">
            Progress: {(progress * 100).toFixed(1)}%
          </span>
          <div className="flex items-center gap-3">
            <ChannelStat
              label="Photons"
              value={counters.sent}
              tone="alice"
            />
            <ChannelStat
              label="Sifted"
              value={counters.sifted}
              tone="quantum"
            />
            <ChannelStat
              label="Errors"
              value={counters.errors}
              tone={counters.errors > 0 ? 'critical' : 'nominal'}
            />
            <ChannelStat
              label="Lost"
              value={counters.lost}
              tone="neutral"
            />
            {eveVisible && (
              <ChannelStat
                label="Intercepted"
                value={counters.intercepted}
                tone="critical"
              />
            )}
          </div>
        </div>

        {speed !== 1 && (
          <span className="rounded-full border border-quantum/20 bg-quantum/8 px-1.5 py-0.5 text-[8px] font-medium text-quantum">
            {speed}×
          </span>
        )}
      </div>
    </div>
  )
}

function ChannelStat({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone: string
}) {
  const color = {
    alice: 'text-alice',
    quantum: 'text-quantum',
    critical: 'text-critical',
    nominal: 'text-nominal',
    neutral: 'text-ink-mute',
  }[tone] ?? 'text-ink-mute'

  return (
    <span className="flex items-center gap-1">
      <span className={cn('text-[10px] font-medium tabular', color)}>
        {value.toLocaleString()}
      </span>
      <span className="text-ink-faint">{label}</span>
    </span>
  )
}
