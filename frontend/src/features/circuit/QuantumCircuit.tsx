import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import type { FlightPhoton } from '@/store/simulationStore'

export interface CircuitPhoton {
  index: number
  bit: number
  basis: number
  bobBasis: number | null
  bobBit: number | null
  intercepted: boolean
  matched: boolean | null
  error: boolean
}

/**
 * IBM-Composer-style circuit for the photon currently under the cursor.
 *
 * BB84 per qubit is: |0⟩ — [X if bit] — [H if diagonal basis] — (channel,
 * optionally Eve) — [H if Bob chose diagonal] — measure. Rendering it this way
 * makes the basis-mismatch mechanism legible rather than abstract.
 */
export function QuantumCircuit({
  photon,
  className,
}: {
  photon: CircuitPhoton | null
  className?: string
}) {
  const gates = useMemo(() => {
    if (!photon) return []
    const list: {
      id: string
      label: string
      title: string
      tone: string
      stage: 'alice' | 'channel' | 'eve' | 'bob'
    }[] = []

    list.push({
      id: 'init',
      label: '|0⟩',
      title: 'Photon initialised in the computational ground state',
      tone: 'border-ink/15 text-ink-soft bg-ink/[0.04]',
      stage: 'alice',
    })

    if (photon.bit === 1) {
      list.push({
        id: 'x',
        label: 'X',
        title: 'Pauli-X — Alice encodes a 1 by flipping the state',
        tone: 'border-alice/45 text-alice bg-alice/10',
        stage: 'alice',
      })
    }

    if (photon.basis === 1) {
      list.push({
        id: 'h-a',
        label: 'H',
        title: 'Hadamard — Alice rotates into the diagonal basis',
        tone: 'border-alice/45 text-alice bg-alice/10',
        stage: 'alice',
      })
    }

    if (photon.intercepted) {
      list.push({
        id: 'eve',
        label: 'M',
        title:
          'Eve measures in transit. If her basis differs from Alice’s, the state collapses into hers and the original polarisation is destroyed.',
        tone: 'border-eve/50 text-eve bg-eve/12',
        stage: 'eve',
      })
    }

    if (photon.bobBasis === 1) {
      list.push({
        id: 'h-b',
        label: 'H',
        title: 'Hadamard — Bob rotates his detector into the diagonal basis',
        tone: 'border-bob/45 text-bob bg-bob/10',
        stage: 'bob',
      })
    }

    list.push({
      id: 'measure',
      label: '⏱',
      title: 'Bob measures in the computational basis',
      tone: 'border-bob/45 text-bob bg-bob/10',
      stage: 'bob',
    })

    return list
  }, [photon])

  if (!photon) {
    return (
      <div
        className={cn(
          'flex h-full min-h-32 items-center justify-center px-5 text-center',
          className,
        )}
      >
        <p className="max-w-xs text-[11px] leading-relaxed text-ink-faint">
          Hover a photon in the replay timeline to inspect the circuit that
          produced it.
        </p>
      </div>
    )
  }

  const outcome = photon.matched === null
    ? { label: 'in flight', tone: 'text-ink-mute' }
    : photon.matched === false
      ? { label: 'basis mismatch — bit discarded', tone: 'text-ink-mute' }
      : photon.error
        ? { label: 'sifted — BIT ERROR', tone: 'text-critical' }
        : { label: 'sifted — bits agree', tone: 'text-nominal' }

  return (
    <div className={cn('px-5 py-4', className)}>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px]">
        <span className="tabular text-ink-faint">
          photon <span className="text-ink-soft">#{photon.index}</span>
        </span>
        <span className="text-ink-faint">
          Alice{' '}
          <span className="text-alice">
            {photon.bit} / {photon.basis === 0 ? '+' : '×'}
          </span>
        </span>
        <span className="text-ink-faint">
          Bob{' '}
          <span className="text-bob">
            {photon.bobBit ?? '—'} / {photon.bobBasis === null ? '—' : photon.bobBasis === 0 ? '+' : '×'}
          </span>
        </span>
        <span className={cn('ml-auto font-medium', outcome.tone)}>{outcome.label}</span>
      </div>

      {/* Qubit wire */}
      <div className="relative">
        <div className="absolute top-1/2 right-0 left-0 h-px -translate-y-1/2 bg-gradient-to-r from-alice/40 via-quantum/30 to-bob/40" />

        <div className="relative flex items-center gap-2 overflow-x-auto pb-1">
          {gates.map((gate, i) => (
            <motion.div
              key={gate.id}
              initial={{ opacity: 0, scale: 0.82 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: i * 0.045, duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              title={gate.title}
              className={cn(
                'relative z-10 grid size-9 shrink-0 cursor-help place-items-center rounded-lg border font-mono text-[12px] font-semibold backdrop-blur-sm',
                gate.tone,
              )}
            >
              {gate.label}
              {gate.stage === 'eve' && (
                <span className="absolute inset-0 animate-[pulse-ring_2s_var(--ease-out-quantum)_infinite] rounded-lg border border-eve/50" />
              )}
            </motion.div>
          ))}

          {/* Classical readout */}
          <div className="relative z-10 ml-1 flex shrink-0 items-center gap-1.5">
            <div className="h-px w-4 bg-ink/20" />
            <div
              className={cn(
                'tabular grid h-9 min-w-9 place-items-center rounded-lg border px-2 font-mono text-[12px] font-semibold',
                photon.error
                  ? 'border-critical/45 bg-critical/12 text-critical'
                  : 'border-ink/15 bg-ink/[0.04] text-ink-soft',
              )}
            >
              {photon.bobBit ?? '—'}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[9.5px] text-ink-faint">
        <span>
          <span className="text-alice">■</span> Alice preparation
        </span>
        {photon.intercepted && (
          <span>
            <span className="text-eve">■</span> Eve interception
          </span>
        )}
        <span>
          <span className="text-bob">■</span> Bob measurement
        </span>
      </div>
    </div>
  )
}

export const toCircuitPhoton = (p: FlightPhoton): CircuitPhoton => ({
  index: p.index,
  bit: p.bit,
  basis: p.basis,
  bobBasis: p.bobBasis,
  bobBit: p.bobBit,
  intercepted: p.intercepted,
  matched: p.matched,
  error: p.error,
})
