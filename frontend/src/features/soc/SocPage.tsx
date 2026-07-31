import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  BarChart3,
  Fingerprint,
  Gauge,
  KeyRound,
  PieChart,
  ScrollText,
  ShieldHalf,
  SignalHigh,
  Siren,
  Waves,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Panel, PanelHeader, Eyebrow } from '@/components/ui/panel'
import { PanelSkeleton, ChartSkeleton } from '@/components/ui/feedback'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { MetricTile, QberGauge } from './MetricTile'
import { QberChart } from '@/features/charts/QberChart'
import {
  AttackStatsChart,
  BasisMatchChart,
  KeyLengthChart,
  NoiseDistributionChart,
} from '@/features/charts/AnalyticsCharts'
import { EventLog } from '@/features/log/EventLog'
import { api } from '@/lib/api'
import {
  useSim,
  shallow,
  selectAuth,
  selectCounters,
  selectKey,
  selectQber,
  selectQberSeries,
  selectSummary,
  selectThreat,
  selectThreshold,
} from '@/store/useSimulation'
import { cn, pct } from '@/lib/utils'
import type { ThreatLevel } from '@/types'

const THREAT_COPY: Record<ThreatLevel, { label: string; detail: string; tone: 'nominal' | 'guarded' | 'elevated' | 'critical' }> = {
  nominal: {
    label: 'NOMINAL',
    detail: 'Error rate at the noise floor. No evidence of interception.',
    tone: 'nominal',
  },
  guarded: {
    label: 'GUARDED',
    detail: 'Slightly elevated errors. Consistent with noise, but worth watching.',
    tone: 'guarded',
  },
  elevated: {
    label: 'ELEVATED',
    detail: 'Errors or adversary information above baseline. A tap is plausible.',
    tone: 'elevated',
  },
  critical: {
    label: 'CRITICAL',
    detail: 'Channel compromised. Key discarded and decryption blocked.',
    tone: 'critical',
  },
}

export default function SocPage() {
  const qber = useSim(selectQber)
  const threshold = useSim(selectThreshold)
  const series = useSim(selectQberSeries)
  const counters = useSim(selectCounters)
  const key = useSim(selectKey, shallow)
  const auth = useSim(selectAuth, shallow)
  const threat = useSim(selectThreat)
  const summary = useSim(selectSummary)

  const statsQuery = useQuery({
    queryKey: ['stats'],
    queryFn: api.stats,
    refetchInterval: 20_000,
  })

  const stats = statsQuery.data
  const threatCopy = THREAT_COPY[threat]

  const noiseValues = useMemo(
    () => stats?.qber_series.map((d) => d.qber) ?? [],
    [stats],
  )

  const integrity = summary?.channel_integrity ?? (auth.status === 'failed' ? 0 : 1)

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldHalf className="size-4 text-quantum" />
            <Eyebrow>Lab Security Overview</Eyebrow>
          </div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-ink">
            Channel Security Overview
          </h1>
        </div>
        <Badge tone={threatCopy.tone} dot pulse={threat === 'critical'}>
          Channel security status {threatCopy.label}
        </Badge>
      </header>

      {/* --- Threat banner --------------------------------------------- */}
      <div
        className={cn(
          'glass flex items-start gap-3 rounded-2xl p-4',
          threat === 'critical' && 'border-critical/40 shadow-[0_0_24px_-20px_rgba(239,68,68,0.45)]',
        )}
      >
        <div
          className={cn(
            'grid size-9 shrink-0 place-items-center rounded-lg border',
            threat === 'critical'
              ? 'border-critical/40 bg-critical/10 text-critical'
              : threat === 'elevated'
                ? 'border-elevated/40 bg-elevated/10 text-elevated'
                : threat === 'guarded'
                  ? 'border-guarded/40 bg-guarded/10 text-guarded'
                  : 'border-nominal/40 bg-nominal/10 text-nominal',
          )}
        >
          <Siren
            className={cn('size-4', threat === 'critical' && 'animate-[blink_1.6s_steps(2,start)_infinite]')}
          />
        </div>
        <div className="min-w-0">
          <p
            className={cn(
              'text-[13px] font-semibold tracking-tight',
              threat === 'critical'
                ? 'text-critical'
                : threat === 'elevated'
                  ? 'text-elevated'
                  : threat === 'guarded'
                    ? 'text-guarded'
                    : 'text-nominal',
            )}
          >
            Channel security status {threatCopy.label}
          </p>
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-soft">
            {threatCopy.detail}
          </p>
        </div>
      </div>

      {/* --- The five SOC vitals ---------------------------------------- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <MetricTile
          label="QBER"
          value={pct(qber, 2)}
          tone={qber > threshold ? 'critical' : qber > threshold * 0.6 ? 'elevated' : 'nominal'}
          icon={<Activity className="size-3.5" />}
          progress={Math.min(1, qber / Math.max(0.001, threshold))}
          alarm={qber > threshold}
          footnote={`abort bound ${pct(threshold, 1)}`}
          hint="Quantum bit error rate on the sacrificed sample. The single most important number on this console."
        />
        <MetricTile
          label="Secure key rate"
          value={pct(key.rate, 2)}
          tone={key.rate > 0.2 ? 'nominal' : key.rate > 0 ? 'elevated' : 'critical'}
          icon={<KeyRound className="size-3.5" />}
          progress={key.rate * 2}
          footnote={`${key.length.toLocaleString()} bits distilled`}
          hint="Final key bits per transmitted photon, after sifting, reconciliation and privacy amplification."
        />
        <MetricTile
          label="Authentication"
          value={
            auth.status === 'verified' ? 'VERIFIED' : auth.status === 'failed' ? 'FAILED' : 'pending'
          }
          tone={
            auth.status === 'verified' ? 'nominal' : auth.status === 'failed' ? 'critical' : 'neutral'
          }
          icon={<Fingerprint className="size-3.5" />}
          alarm={auth.status === 'failed'}
          footnote={auth.tag ? `tag ${auth.tag.slice(0, 12)}…` : 'HMAC-SHA256'}
          hint="Wegman–Carter authentication of the classical channel. The only defence that catches a man-in-the-middle."
        />
        <MetricTile
          label="Channel integrity"
          value={pct(integrity, 0)}
          tone={integrity > 0.7 ? 'nominal' : integrity > 0.35 ? 'elevated' : 'critical'}
          icon={<SignalHigh className="size-3.5" />}
          progress={integrity}
          alarm={integrity < 0.35}
          hint="Composite of measured error rate and adversary information. Zero when authentication fails."
        />
        <MetricTile
          label="Channel security status"
          value={threatCopy.label}
          tone={threatCopy.tone}
          icon={<Siren className="size-3.5" />}
          alarm={threat === 'critical'}
          footnote={`${counters.intercepted} photons touched`}
          hint="Derived from QBER, authentication state and Eve's information bound."
        />
      </div>

      {/* --- Live telemetry --------------------------------------------- */}
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel className="xl:col-span-2">
          <PanelHeader
            icon={<Activity className="size-4" />}
            title="QBER over time"
            subtitle="Live estimate during the current transmission"
          />
          <ErrorBoundary label="The QBER chart">
            <QberChart data={series} threshold={threshold} height={220} />
          </ErrorBoundary>
        </Panel>

        <Panel>
          <PanelHeader
            icon={<Gauge className="size-4" />}
            title="Error gauge"
            subtitle="Reading against the abort bound"
            accent={qber > threshold ? 'critical' : 'nominal'}
          />
          <div className="grid place-items-center py-6">
            <QberGauge qber={qber} threshold={threshold} />
          </div>
        </Panel>
      </div>

      {/* --- Historical analytics --------------------------------------- */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHeader
            icon={<BarChart3 className="size-4" />}
            title="Attack statistics"
            subtitle="Outcomes by adversary strategy across all stored runs"
          />
          <ErrorBoundary label="The attack chart">
            {statsQuery.isPending ? (
              <ChartSkeleton />
            ) : stats ? (
              <AttackStatsChart stats={stats} />
            ) : null}
          </ErrorBoundary>
        </Panel>

        <Panel>
          <PanelHeader
            icon={<Waves className="size-4" />}
            title="Noise distribution"
            subtitle="How measured error rates cluster across sessions"
          />
          <ErrorBoundary label="The noise chart">
            {statsQuery.isPending ? (
              <ChartSkeleton />
            ) : (
              <NoiseDistributionChart values={noiseValues} threshold={threshold} />
            )}
          </ErrorBoundary>
        </Panel>

        <Panel>
          <PanelHeader
            icon={<PieChart className="size-4" />}
            title="Basis matching"
            subtitle="Sifting yield for the current transmission"
          />
          <ErrorBoundary label="The basis chart">
            <BasisMatchChart matched={counters.matched} mismatched={counters.mismatched} />
          </ErrorBoundary>
        </Panel>

        <Panel>
          <PanelHeader
            icon={<KeyRound className="size-4" />}
            title="Secure key length"
            subtitle="Key rate across recent sessions"
          />
          <ErrorBoundary label="The key rate chart">
            {statsQuery.isPending ? (
              <ChartSkeleton />
            ) : stats ? (
              <KeyLengthChart data={stats.qber_series} />
            ) : null}
          </ErrorBoundary>
        </Panel>
      </div>

      {/* --- Fleet summary + log ---------------------------------------- */}
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel className="xl:col-span-2">
          <PanelHeader
            icon={<ShieldHalf className="size-4" />}
            title="Session summary"
            subtitle="Every experiment persisted to the session database"
          />
          {statsQuery.isPending ? (
            <PanelSkeleton rows={2} className="border-0 bg-transparent shadow-none" />
          ) : stats ? (
            <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3 lg:grid-cols-6">
              <Summary label="Sessions" value={String(stats.total_experiments)} />
              <Summary label="Secure" value={String(stats.secure_sessions)} tone="text-nominal" />
              <Summary
                label="Compromised"
                value={String(stats.compromised_sessions)}
                tone="text-critical"
              />
              <Summary label="Mean QBER" value={pct(stats.average_qber, 2)} />
              <Summary label="Mean key rate" value={pct(stats.average_key_rate, 1)} />
              <Summary label="Key bits total" value={stats.total_key_bits.toLocaleString()} />
            </div>
          ) : null}
        </Panel>

        <Panel className="flex flex-col">
          <PanelHeader
            icon={<ScrollText className="size-4" />}
            title="Live event log"
            subtitle="Protocol milestones"
          />
          <ErrorBoundary label="The event log">
            <EventLog className="h-[260px]" />
          </ErrorBoundary>
        </Panel>
      </div>
    </div>
  )
}

function Summary({
  label,
  value,
  tone = 'text-ink',
}: {
  label: string
  value: string
  tone?: string
}) {
  return (
    <div className="rounded-lg border border-ink/8 bg-ink/[0.025] px-3 py-2.5">
      <p className="text-[9px] tracking-[0.1em] text-ink-faint uppercase">{label}</p>
      <p className={cn('tabular mt-1 text-[17px] font-semibold tracking-tight', tone)}>
        {value}
      </p>
    </div>
  )
}
