import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import {
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Panel, PanelHeader, Eyebrow } from '@/components/ui/panel'
import { PanelSkeleton, EmptyState, Dialog, DialogContent } from '@/components/ui/feedback'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tooltip,
} from '@/components/ui/controls'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { QuantumCircuit } from '@/features/circuit/QuantumCircuit'
import { metaFromKey } from '@/features/eve/attackMeta'
import { useAttacks } from '@/store/useAttacks'
import { api } from '@/lib/api'
import { useAuth } from '@/store/AuthContext'
import { cn, formatTime, pct, relativeTime } from '@/lib/utils'
import type { Experiment } from '@/types'

const FILTERS: { value: string; label: string }[] = [
  { value: 'all', label: 'All strategies' },
  { value: 'none', label: 'No attack' },
  { value: 'intercept_resend', label: 'Intercept-resend' },
  { value: 'fractional_intercept', label: 'Fractional intercept' },
  { value: 'beam_splitting', label: 'Beam splitting' },
  { value: 'mitm', label: 'Man-in-the-middle' },
]

export default function HistoryPage() {
  const { sessionId } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { can } = useAuth()
  const getAttack = useAttacks((s) => s.getAttack)
  const [filter, setFilter] = useState('all')
  const [outcome, setOutcome] = useState('all')

  const listQuery = useQuery({
    queryKey: ['experiments', filter, outcome],
    queryFn: () =>
      api.experiments({
        limit: 100,
        ...(filter !== 'all' ? { attack: filter } : {}),
        ...(outcome !== 'all' ? { secure: outcome === 'secure' } : {}),
      }),
  })

  const detailQuery = useQuery({
    queryKey: ['experiment', sessionId],
    queryFn: () => api.experiment(sessionId as string),
    enabled: Boolean(sessionId),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteExperiment(id),
    // Optimistic: drop the row immediately, restore it if the server disagrees.
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['experiments', filter, outcome] })
      const previous = queryClient.getQueryData<Experiment[]>([
        'experiments',
        filter,
        outcome,
      ])
      queryClient.setQueryData<Experiment[]>(['experiments', filter, outcome], (rows) =>
        rows?.filter((row) => row.session_id !== id),
      )
      return { previous }
    },
    onError: (error: Error, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['experiments', filter, outcome], context.previous)
      }
      toast.error('Could not delete the experiment', { description: error.message })
    },
    onSuccess: () => {
      toast.success('Experiment removed from the mission database')
      void queryClient.invalidateQueries({ queryKey: ['stats'] })
    },
  })

  const [downloading, setDownloading] = useState<string | null>(null)

  const download = async (id: string, format: 'pdf' | 'csv') => {
    setDownloading(`${id}-${format}`)
    try {
      await api.downloadReport(id, format)
      toast.success(`${format.toUpperCase()} report generated`)
    } catch (error) {
      toast.error('Report generation failed', {
        description: error instanceof Error ? error.message : undefined,
      })
    } finally {
      setDownloading(null)
    }
  }

  const rows = listQuery.data ?? []

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <FlaskConical className="size-4 text-quantum" />
            <Eyebrow>Mission database</Eyebrow>
          </div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-ink">
            Experiment history
          </h1>
          <p className="mt-1 text-[12.5px] text-ink-mute">
            Every run is persisted with its full photon log and event timeline.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FILTERS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={outcome} onValueChange={setOutcome}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All outcomes</SelectItem>
              <SelectItem value="secure">Secure only</SelectItem>
              <SelectItem value="compromised">Compromised</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </header>

      <Panel>
        <PanelHeader
          icon={<FlaskConical className="size-4" />}
          title={`${rows.length} experiment${rows.length === 1 ? '' : 's'}`}
          subtitle="Newest first · click a row for the full record"
        />

        {listQuery.isPending ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <PanelSkeleton key={i} rows={1} className="border-0 shadow-none" />
            ))}
          </div>
        ) : listQuery.isError ? (
          <EmptyState
            icon={<ShieldAlert className="size-4" />}
            title="Could not load the mission database"
            hint={listQuery.error instanceof Error ? listQuery.error.message : undefined}
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<FlaskConical className="size-4" />}
            title="No experiments match this filter"
            hint="Run a transmission from Mission Control and it will be recorded here automatically."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] border-collapse text-left">
              <thead>
                <tr className="border-b border-ink/8">
                  {[
                    'Session',
                    'When',
                    'Adversary',
                    'QBER',
                    'Key bits',
                    'Key rate',
                    'Verdict',
                    '',
                  ].map((heading) => (
                    <th
                      key={heading}
                      className="px-4 py-2.5 text-[9.5px] font-semibold tracking-[0.1em] text-ink-faint uppercase"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <motion.tr
                    key={row.session_id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: Math.min(i * 0.015, 0.3) }}
                    onClick={() => navigate(`/history/${row.session_id}`)}
                    className="group cursor-pointer border-b border-ink/5 transition-colors hover:bg-ink/[0.035]"
                  >
                    <td className="px-4 py-2.5">
                      <span className="tabular font-mono text-[11px] text-ink-soft">
                        {row.session_id.slice(0, 12)}
                      </span>
                      <p className="mt-0.5 text-[9.5px] text-ink-faint">
                        {row.photon_count} photons · {row.operator}
                      </p>
                    </td>
                    <td className="px-4 py-2.5">
                      <Tooltip content={formatTime(row.created_at)}>
                        <span className="text-[11px] text-ink-mute">
                          {relativeTime(row.created_at)}
                        </span>
                      </Tooltip>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="text-[11px] text-ink-soft">
                        {getAttack(row.attack)?.label ?? row.attack}
                      </span>
                      {row.attack !== 'none' && (
                        <p className="tabular mt-0.5 text-[9.5px] text-ink-faint">
                          {pct(row.attack_strength, 0)} strength
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={cn(
                          'tabular text-[12px] font-medium',
                          row.qber > row.qber_threshold ? 'text-critical' : 'text-ink-soft',
                        )}
                      >
                        {pct(row.qber, 2)}
                      </span>
                    </td>
                    <td className="tabular px-4 py-2.5 text-[12px] text-ink-soft">
                      {row.secure_key_length.toLocaleString()}
                    </td>
                    <td className="tabular px-4 py-2.5 text-[12px] text-ink-soft">
                      {pct(row.secure_key_rate, 1)}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={row.secure ? 'nominal' : 'critical'}>
                        {row.secure ? (
                          <>
                            <ShieldCheck className="size-2.5" /> secure
                          </>
                        ) : (
                          <>
                            <ShieldAlert className="size-2.5" />
                            {row.authenticated ? 'qber breach' : 'auth failed'}
                          </>
                        )}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <div
                        className="flex items-center justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {can('report') && (
                          <>
                            <Tooltip content="Download PDF mission report">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Download PDF report"
                                onClick={() => void download(row.session_id, 'pdf')}
                                disabled={downloading === `${row.session_id}-pdf`}
                              >
                                {downloading === `${row.session_id}-pdf` ? (
                                  <Loader2 className="size-3.5 animate-spin" />
                                ) : (
                                  <FileText className="size-3.5" />
                                )}
                              </Button>
                            </Tooltip>
                            <Tooltip content="Download per-photon CSV">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Download CSV"
                                onClick={() => void download(row.session_id, 'csv')}
                                disabled={downloading === `${row.session_id}-csv`}
                              >
                                {downloading === `${row.session_id}-csv` ? (
                                  <Loader2 className="size-3.5 animate-spin" />
                                ) : (
                                  <FileSpreadsheet className="size-3.5" />
                                )}
                              </Button>
                            </Tooltip>
                          </>
                        )}
                        <Tooltip content="Delete this experiment">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Delete experiment"
                            onClick={() => deleteMutation.mutate(row.session_id)}
                            className="hover:text-critical"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </Tooltip>
                      </div>
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* --- Detail drawer --------------------------------------------- */}
      <Dialog
        open={Boolean(sessionId)}
        onOpenChange={(open) => {
          if (!open) navigate('/history')
        }}
      >
        <DialogContent
          title={`Session ${sessionId?.slice(0, 16) ?? ''}`}
          description="Full record as stored in the mission database"
        >
          <div className="max-h-[70vh] overflow-y-auto p-5">
            {detailQuery.isPending ? (
              <PanelSkeleton rows={6} className="border-0 shadow-none" />
            ) : detailQuery.isError ? (
              <EmptyState
                icon={<ShieldAlert className="size-4" />}
                title="Could not load this experiment"
                hint={
                  detailQuery.error instanceof Error ? detailQuery.error.message : undefined
                }
              />
            ) : detailQuery.data ? (
              <ErrorBoundary label="The experiment detail">
                <ExperimentDetailView
                  detail={detailQuery.data}
                  onDownload={download}
                  downloading={downloading}
                  canReport={can('report')}
                />
              </ErrorBoundary>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ExperimentDetailView({
  detail,
  onDownload,
  downloading,
  canReport,
}: {
  detail: import('@/types').ExperimentDetail
  onDownload: (id: string, format: 'pdf' | 'csv') => Promise<void>
  downloading: string | null
  canReport: boolean
}) {
  const [photonIndex, setPhotonIndex] = useState(0)
  const photon = detail.photons[photonIndex]

  return (
    <div className="space-y-5">
      <div
        className={cn(
          'rounded-xl border p-4',
          detail.secure
            ? 'border-nominal/35 bg-nominal/8'
            : 'border-critical/40 bg-critical/8',
        )}
      >
        <div className="flex items-center gap-2">
          {detail.secure ? (
            <ShieldCheck className="size-4 text-nominal" />
          ) : (
            <ShieldAlert className="size-4 text-critical" />
          )}
          <span
            className={cn(
              'text-[12.5px] font-semibold',
              detail.secure ? 'text-nominal' : 'text-critical',
            )}
          >
            {detail.secure ? 'Channel secure — key accepted' : 'Channel compromised — key discarded'}
          </span>
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-ink-soft">
          {detail.secure
            ? 'Error rate stayed inside the bound and the classical channel authenticated. Bob was cleared to decrypt.'
            : !detail.authenticated
              ? 'The classical authentication tag did not verify — a relay was impersonating an endpoint.'
              : 'The measured error rate exceeded the abort threshold, the signature of an eavesdropper measuring photons in transit.'}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="QBER" value={pct(detail.qber, 2)} />
        <Field label="True QBER" value={pct(detail.true_qber, 2)} />
        <Field label="Threshold" value={pct(detail.qber_threshold, 1)} />
        <Field label="Sifted" value={String(detail.sifted_length)} />
        <Field label="Key bits" value={String(detail.secure_key_length)} />
        <Field label="Key rate" value={pct(detail.secure_key_rate, 2)} />
        <Field label="Eve info" value={pct(detail.eve_information, 1)} />
        <Field label="Integrity" value={pct(detail.channel_integrity, 0)} />
        <Field label="Adversary" value={metaFromKey(detail.attack).label ?? detail.attack} />
        <Field label="Strength" value={pct(detail.attack_strength, 0)} />
        <Field label="Noise" value={pct(detail.channel_noise, 1)} />
        <Field label="Photons" value={String(detail.photon_count)} />
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <Eyebrow>Photon inspector</Eyebrow>
          <span className="tabular text-[10px] text-ink-faint">
            {photonIndex + 1} / {detail.photons.length}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={Math.max(0, detail.photons.length - 1)}
          value={photonIndex}
          onChange={(e) => setPhotonIndex(Number(e.target.value))}
          className="w-full accent-[var(--color-quantum)]"
          aria-label="Select photon"
        />
        <div className="mt-2 rounded-xl border border-ink/8 bg-ink/[0.02]">
          {photon && (
            <QuantumCircuit
              photon={{
                index: photon.index,
                bit: photon.alice_bit,
                basis: photon.alice_basis,
                bobBasis: photon.bob_basis,
                bobBit: photon.bob_bit,
                intercepted: photon.eve_intercepted,
                matched: photon.basis_match,
                error: photon.error,
              }}
            />
          )}
        </div>
      </div>

      <div>
        <Eyebrow>Event timeline</Eyebrow>
        <div className="mt-2 max-h-44 overflow-y-auto rounded-xl border border-ink/8 bg-ink/[0.02] p-2">
          {detail.events
            .filter((e) => !e.type.startsWith('photon_') && !e.type.startsWith('basis_'))
            .map((event) => (
              <div
                key={event.seq}
                className="flex items-baseline gap-2 rounded px-2 py-1 hover:bg-ink/[0.03]"
              >
                <span className="tabular w-8 shrink-0 text-[9px] text-ink-faint">
                  {event.seq}
                </span>
                <span className="font-mono text-[10.5px] text-quantum-bright">
                  {event.type}
                </span>
              </div>
            ))}
        </div>
      </div>

      {canReport && (
        <div className="flex gap-2 border-t border-ink/8 pt-4">
          <Button
            variant="secondary"
            onClick={() => void onDownload(detail.session_id, 'pdf')}
            disabled={downloading === `${detail.session_id}-pdf`}
          >
            {downloading === `${detail.session_id}-pdf` ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <FileText className="size-4" />
            )}
            PDF mission report
          </Button>
          <Button
            variant="secondary"
            onClick={() => void onDownload(detail.session_id, 'csv')}
            disabled={downloading === `${detail.session_id}-csv`}
          >
            {downloading === `${detail.session_id}-csv` ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="size-4" />
            )}
            Per-photon CSV
          </Button>
        </div>
      )}
    </div>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-ink/8 bg-ink/[0.025] px-3 py-2">
      <p className="text-[9px] tracking-[0.1em] text-ink-faint uppercase">{label}</p>
      <p className="tabular mt-0.5 text-[13px] font-semibold text-ink">{value}</p>
    </div>
  )
}
