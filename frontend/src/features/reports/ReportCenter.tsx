import { useState } from 'react'
import { motion } from 'framer-motion'
import {
  FileSpreadsheet,
  FileText,
  Loader2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Eyebrow } from '@/components/ui/panel'
import { EmptyState } from '@/components/ui/feedback'
import { QberChart } from '@/features/charts/QberChart'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { useServices } from '@/services'
import { useAuth } from '@/store/AuthContext'
import { STAGES } from '@/protocol/stages'
import { useAttackMeta } from '@/features/eve/attackMeta'
import { cn, pct } from '@/lib/utils'
import {
  useProtocol,
  shallow,
  selectStageStatuses,
  selectVerdict,
} from '@/store/useProtocol'
import { useSim, selectQberSeries, selectThreshold } from '@/store/useSimulation'

/**
 * Experiment summary for the completed run.
 *
 * Reads the projected protocol state and hands export off to the service layer;
 * the PDF and CSV themselves are rendered server-side from the persisted record,
 * so what you export always matches what was actually stored.
 */
export function ReportCenter({ className }: { className?: string }) {
  const { qkd } = useServices()
  const { can } = useAuth()
  const verdict = useProtocol(selectVerdict, shallow)
  const statuses = useProtocol(selectStageStatuses, shallow)
  const state = useProtocol((v) => v.state)
  const series = useSim(selectQberSeries)
  const threshold = useSim(selectThreshold)

  const [busy, setBusy] = useState<'pdf' | 'csv' | null>(null)

  const report = state.report
  const sessionId = state.sessionId

  const download = async (format: 'pdf' | 'csv') => {
    if (!sessionId) return
    setBusy(format)
    try {
      await qkd.downloadReport(sessionId, format)
      toast.success(`${format.toUpperCase()} report generated`)
    } catch (error) {
      toast.error('Report generation failed', {
        description: error instanceof Error ? error.message : undefined,
      })
    } finally {
      setBusy(null)
    }
  }

  // Called before the early return so the hook order is the same on every render.
  const meta = useAttackMeta(report?.attack ?? 'none')

  if (!report || !verdict) {
    return (
      <EmptyState
        className={className}
        icon={<FileText className="size-4" />}
        title="No completed experiment yet"
        hint="Run a transmission to the end and the full report — verdict, stage trace, charts and exports — assembles here."
      />
    )
  }

  const completed = STAGES.filter((s) => statuses[s.id] === 'completed').length

  return (
    <div className={cn('flex flex-col gap-4 p-1', className)}>
      {/* ── Verdict banner ───────────────────────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className={cn(
          'flex items-start gap-3 rounded-xl border p-4',
          verdict.secure
            ? 'border-nominal/35 bg-nominal/8'
            : 'border-critical/40 bg-critical/8',
        )}
      >
        {verdict.secure ? (
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-nominal" />
        ) : (
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-critical" />
        )}
        <div className="min-w-0">
          <p
            className={cn(
              'font-display text-[15px] font-semibold tracking-tight',
              verdict.secure ? 'text-nominal' : 'text-critical',
            )}
          >
            {verdict.secure
              ? 'Channel secure — key accepted'
              : 'Channel compromised — key discarded'}
          </p>
          <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
            {verdict.reason}
          </p>
          <p className="mt-1.5 font-mono text-[10px] text-ink-faint">
            session {report.session_id} · seed {report.seed} · {completed}/16 stages
          </p>
        </div>
      </motion.div>

      {/* ── Headline figures ─────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Figure label="QBER" value={pct(report.qber, 2)} tone={report.qber > report.qber_threshold ? 'text-critical' : 'text-nominal'} />
        <Figure label="Abort bound" value={pct(report.qber_threshold, 1)} />
        <Figure label="Photons" value={report.photon_count.toLocaleString()} />
        <Figure label="Sifted" value={report.sifted_length.toLocaleString()} />
        <Figure label="Final key" value={`${report.secure_key_length.toLocaleString()} b`} tone={report.secure_key_length > 0 ? 'text-nominal' : 'text-critical'} />
        <Figure label="Key rate" value={pct(report.secure_key_rate, 2)} />
      </div>

      {/* ── Attack summary ───────────────────────────────────────── */}
      <div className="rounded-xl border border-ink/8 bg-ink/[0.02] p-4">
        <Eyebrow>Adversary model</Eyebrow>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-display text-[13px] font-semibold text-ink">
            {meta?.label ?? report.attack_label}
          </span>
          {report.attack !== 'none' && (
            <span className="tabular text-[10px] text-ink-faint">
              {pct(report.attack_strength, 0)} strength ·{' '}
              {report.photons_intercepted.toLocaleString()} photons touched
            </span>
          )}
        </div>
        <p className="mt-2 text-[11.5px] leading-relaxed text-ink-soft">
          {meta?.signature ?? '—'}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Figure label="Eve information" value={pct(report.eve_information, 1)} tone="text-elevated" small />
          <Figure label="Correction leak" value={pct(report.leak_fraction, 1)} small />
          <Figure label="Authentication" value={report.authenticated ? 'verified' : 'FAILED'} tone={report.authenticated ? 'text-nominal' : 'text-critical'} small />
          <Figure label="Integrity" value={pct(report.channel_integrity, 0)} small />
        </div>
      </div>

      {/* ── QBER trace ───────────────────────────────────────────── */}
      <div className="rounded-xl border border-ink/8 bg-ink/[0.02] pt-3">
        <Eyebrow className="px-4">QBER across the run</Eyebrow>
        <ErrorBoundary label="The report chart">
          <QberChart data={series} threshold={threshold} height={180} />
        </ErrorBoundary>
      </div>

      {/* ── Stage trace ──────────────────────────────────────────── */}
      <div className="rounded-xl border border-ink/8 bg-ink/[0.02] p-4">
        <Eyebrow>Protocol trace</Eyebrow>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {STAGES.map((stage) => {
            const done = statuses[stage.id] === 'completed'
            return (
              <span
                key={stage.id}
                title={stage.description}
                className={cn(
                  'cursor-help rounded-md border px-1.5 py-0.5 text-[9.5px] font-medium',
                  done
                    ? 'border-nominal/30 bg-nominal/10 text-nominal'
                    : 'border-ink/10 bg-ink/[0.02] text-ink-faint',
                )}
              >
                {stage.index + 1}. {stage.label}
              </span>
            )
          })}
        </div>
      </div>

      {/* ── Exports ──────────────────────────────────────────────── */}
      {can('report') && (
        <div className="flex flex-wrap gap-2 border-t border-ink/8 pt-3">
          <Button
            variant="secondary"
            onClick={() => void download('pdf')}
            disabled={busy !== null}
          >
            {busy === 'pdf' ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <FileText className="size-4" />
            )}
            Export PDF report
          </Button>
          <Button
            variant="secondary"
            onClick={() => void download('csv')}
            disabled={busy !== null}
          >
            {busy === 'csv' ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="size-4" />
            )}
            Export per-photon CSV
          </Button>
        </div>
      )}
    </div>
  )
}

function Figure({
  label,
  value,
  tone = 'text-ink',
  small,
}: {
  label: string
  value: string
  tone?: string
  small?: boolean
}) {
  return (
    <div className="rounded-lg border border-ink/8 bg-ink/[0.025] px-2.5 py-2">
      <p className="text-[9px] tracking-[0.1em] text-ink-faint uppercase">{label}</p>
      <p
        className={cn(
          'tabular mt-0.5 font-semibold tracking-tight',
          small ? 'text-[13px]' : 'text-[16px]',
          tone,
        )}
      >
        {value}
      </p>
    </div>
  )
}
