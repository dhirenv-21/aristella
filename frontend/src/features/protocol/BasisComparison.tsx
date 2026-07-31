import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowDown } from 'lucide-react'
import { Eyebrow } from '@/components/ui/panel'
import { Slider, Tooltip } from '@/components/ui/controls'
import { EmptyState } from '@/components/ui/feedback'
import { cn, pct } from '@/lib/utils'
import { useProtocol, shallow, selectBasisData } from '@/store/useProtocol'

const SYMBOL = (b: number): string => (b === 0 ? '+' : b === 1 ? '×' : '·')

/**
 * Basis reconciliation, shown rather than described.
 *
 * Three rows share one column grid: Alice's basis, Bob's basis, and the
 * surviving bit. Columns where the bases disagree drain away — which is the
 * whole point of sifting, and the reason the key is half the length of the
 * transmission.
 */
export function BasisComparison({ className }: { className?: string }) {
  const { aliceBases, bobBases, aliceBits, matches } = useProtocol(
    selectBasisData,
    shallow,
  )
  const [window, setWindow] = useState(32)

  const matchSet = useMemo(() => new Set(matches), [matches])

  // Showing 2048 columns would be unreadable; show a window from the start of
  // the run, which is where the pattern is easiest to follow.
  const count = Math.min(window, aliceBases.length)
  const indices = useMemo(
    () => Array.from({ length: count }, (_, i) => i),
    [count],
  )

  if (aliceBases.length === 0) {
    return (
      <EmptyState
        className={className}
        title="No bases to compare yet"
        hint="Alice and Bob choose their bases independently. Once photons are measured, the columns where they happened to agree become the sifted key."
      />
    )
  }

  const kept = indices.filter((i) => matchSet.has(i)).length

  return (
    <div className={cn('flex flex-col gap-3 p-1', className)}>
      {/* ── Controls ─────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-3">
        <Eyebrow>Showing first {count} of {aliceBases.length} photons</Eyebrow>
        <div className="ml-auto flex w-40 items-center gap-2">
          <span className="text-[9px] text-ink-faint">window</span>
          <Slider
            value={[window]}
            min={8}
            max={Math.min(96, Math.max(8, aliceBases.length))}
            step={8}
            onValueChange={([v]) => setWindow(v ?? 32)}
            aria-label="Comparison window size"
          />
        </div>
      </div>

      {/* ── The grid ─────────────────────────────────────────────── */}
      <div className="overflow-x-auto">
        <div
          className="grid min-w-fit gap-[3px]"
          style={{ gridTemplateColumns: `repeat(${count}, minmax(18px, 1fr))` }}
        >
          {/* Row 1 — Alice's basis */}
          {indices.map((i) => (
            <Cell
              key={`a-${i}`}
              symbol={SYMBOL(aliceBases[i] ?? -1)}
              tone="alice"
              dimmed={!matchSet.has(i)}
              title={`Photon ${i} · Alice chose ${SYMBOL(aliceBases[i] ?? -1)}`}
            />
          ))}

          {/* Row 2 — Bob's basis */}
          {indices.map((i) => (
            <Cell
              key={`b-${i}`}
              symbol={SYMBOL(bobBases[i] ?? -1)}
              tone="bob"
              dimmed={!matchSet.has(i)}
              title={`Photon ${i} · Bob chose ${SYMBOL(bobBases[i] ?? -1)}`}
            />
          ))}

          {/* Row 3 — the surviving bit */}
          {indices.map((i) => {
            const keep = matchSet.has(i)
            return (
              <AnimatePresence key={`k-${i}`} mode="wait">
                {keep ? (
                  <motion.div
                    key="keep"
                    initial={{ opacity: 0, scale: 0.7, y: -4 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{
                      duration: 0.3,
                      delay: Math.min(i * 0.012, 0.4),
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className="grid h-6 place-items-center rounded border border-nominal/45 bg-nominal/12 font-mono text-[11px] font-semibold text-nominal"
                    title={`Photon ${i} · kept · bit ${aliceBits[i]}`}
                  >
                    {aliceBits[i]}
                  </motion.div>
                ) : (
                  <motion.div
                    key="drop"
                    initial={{ opacity: 0.35 }}
                    animate={{ opacity: 0.12 }}
                    transition={{ duration: 0.4 }}
                    className="grid h-6 place-items-center rounded border border-dashed border-ink/15 font-mono text-[10px] text-ink-faint"
                    title={`Photon ${i} · bases differed · discarded`}
                  >
                    —
                  </motion.div>
                )}
              </AnimatePresence>
            )
          })}
        </div>
      </div>

      {/* ── Row legend ───────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[9.5px] text-ink-faint">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-[2px] bg-alice/70" /> Alice basis
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-[2px] bg-bob/70" /> Bob basis
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-[2px] bg-nominal/70" /> kept — bases agreed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-[2px] border border-dashed border-ink/25" /> discarded
        </span>
      </div>

      {/* ── Outcome ──────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 rounded-xl border border-ink/8 bg-ink/[0.025] px-4 py-3">
        <ArrowDown className="size-4 shrink-0 text-quantum" />
        <p className="text-[11.5px] leading-relaxed text-ink-soft">
          <span className="tabular font-semibold text-nominal">{kept}</span> of{' '}
          <span className="tabular font-semibold text-ink">{count}</span> shown
          columns survived sifting
          {aliceBases.length > 0 && (
            <>
              {' '}— <span className="tabular font-semibold text-quantum-bright">
                {pct(matches.length / aliceBases.length, 1)}
              </span>{' '}
              across the whole run.
            </>
          )}{' '}
          Two independent random basis choices agree about half the time, which
          is exactly what the protocol predicts.
        </p>
      </div>
    </div>
  )
}

function Cell({
  symbol,
  tone,
  dimmed,
  title,
}: {
  symbol: string
  tone: 'alice' | 'bob'
  dimmed: boolean
  title: string
}) {
  return (
    <Tooltip content={title}>
      <div
        className={cn(
          'grid h-6 cursor-help place-items-center rounded border font-mono text-[11px] font-semibold transition-opacity duration-300',
          tone === 'alice'
            ? 'border-alice/35 bg-alice/10 text-alice'
            : 'border-bob/35 bg-bob/10 text-bob',
          dimmed && 'opacity-25',
        )}
      >
        {symbol}
      </div>
    </Tooltip>
  )
}
