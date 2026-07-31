import { useEffect, useReducer } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { cn } from '@/lib/utils'

/**
 * The landing page's background: BB84 walking itself, forever.
 *
 * This is not decoration. Someone who watches it for one cycle has seen the
 * whole protocol — a message becomes bits, bits are polarised into photons,
 * photons cross a channel, measurement keeps only the matching bases, and a
 * shared secret drops out. The page is trying to teach before anyone reads a
 * word or clicks anything.
 *
 * It sits behind the content at low contrast and never competes for attention,
 * so it has to survive being half-ignored: each stage is legible on its own,
 * and the cycle is slow enough to follow with peripheral vision.
 */

interface Stage {
  label: string
  detail: string
  render: (key: number) => React.ReactNode
}

const BITS = [1, 0, 1, 1, 0, 0, 1, 0]
const BASES = [0, 1, 0, 0, 1, 1, 0, 1]
/** Bob's guesses. Half agree with Alice — the sifting is real, not decorative. */
const BOB = [0, 1, 1, 0, 1, 0, 0, 1]

const CELL = 'grid size-7 place-items-center rounded-md border text-[12px] font-semibold tabular'

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap justify-center gap-1.5">{children}</div>
}

function Cell({
  children,
  tone,
  delay,
}: {
  children: React.ReactNode
  tone: string
  delay: number
}) {
  return (
    <motion.span
      initial={{ opacity: 0, y: 6, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className={cn(CELL, tone)}
    >
      {children}
    </motion.span>
  )
}

const QUANTUM = 'border-quantum/35 bg-quantum/10 text-quantum-bright'
const PHOTON = 'border-photon/35 bg-photon/10 text-photon'
const NEUTRAL = 'border-ink/12 bg-ink/[0.03] text-ink-soft'
const KEEP = 'border-nominal/35 bg-nominal/10 text-nominal'
const DROP = 'border-ink/8 bg-ink/[0.02] text-ink-faint'

const STAGES: Stage[] = [
  {
    label: 'Plaintext',
    detail: 'Alice has something to say',
    render: () => (
      <Row>
        {'HELLO BOB'.split('').map((char, i) => (
          <Cell key={i} tone={NEUTRAL} delay={i * 0.05}>
            {char === ' ' ? ' ' : char}
          </Cell>
        ))}
      </Row>
    ),
  },
  {
    label: 'Random bits',
    detail: 'Unpredictable, or the key is worthless',
    render: () => (
      <Row>
        {BITS.map((bit, i) => (
          <Cell key={i} tone={bit ? QUANTUM : NEUTRAL} delay={i * 0.06}>
            {bit}
          </Cell>
        ))}
      </Row>
    ),
  },
  {
    label: 'Random bases',
    detail: 'A filter per photon: + or ×',
    render: () => (
      <Row>
        {BASES.map((basis, i) => (
          <Cell key={i} tone={basis ? PHOTON : QUANTUM} delay={i * 0.06}>
            {basis ? '×' : '+'}
          </Cell>
        ))}
      </Row>
    ),
  },
  {
    label: 'Photon encoding',
    detail: 'Bit and basis collapse into one polarisation',
    render: () => (
      <Row>
        {BITS.map((bit, i) => {
          const basis = BASES[i] as number
          const angle = basis === 0 ? (bit ? 90 : 0) : bit ? 135 : 45
          return (
            <motion.span
              key={i}
              initial={{ opacity: 0, scale: 0.4 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: i * 0.07, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className={cn(
                'grid size-7 place-items-center rounded-full border',
                basis ? 'border-photon/40 bg-photon/8' : 'border-quantum/40 bg-quantum/8',
              )}
            >
              <span
                className={cn('block h-px w-3.5', basis ? 'bg-photon' : 'bg-quantum-bright')}
                style={{ transform: `rotate(-${angle}deg)` }}
              />
            </motion.span>
          )
        })}
      </Row>
    ),
  },
  {
    label: 'Quantum channel',
    detail: 'Cannot be copied — only measured, and measuring shows',
    render: () => (
      <div className="relative flex h-8 w-full max-w-[320px] items-center">
        <span className="absolute inset-x-0 h-px bg-gradient-to-r from-transparent via-quantum/35 to-transparent" />
        {BITS.map((_, i) => (
          <motion.span
            key={i}
            initial={{ left: '0%', opacity: 0 }}
            animate={{ left: '100%', opacity: [0, 1, 1, 0] }}
            transition={{
              delay: i * 0.12,
              duration: 1.6,
              ease: 'linear',
            }}
            className={cn(
              'absolute size-1.5 rounded-full',
              BASES[i] ? 'bg-photon' : 'bg-quantum-bright',
            )}
          />
        ))}
      </div>
    ),
  },
  {
    label: 'Measurement',
    detail: 'Bob guesses a basis for each one',
    render: () => (
      <Row>
        {BOB.map((basis, i) => (
          <Cell key={i} tone={basis === BASES[i] ? KEEP : DROP} delay={i * 0.06}>
            {basis ? '×' : '+'}
          </Cell>
        ))}
      </Row>
    ),
  },
  {
    label: 'Sifting',
    detail: 'Mismatched bases are announced and thrown away',
    render: () => (
      <Row>
        {BITS.map((bit, i) => {
          const kept = BOB[i] === BASES[i]
          return (
            <motion.span
              key={i}
              initial={{ opacity: 1, scale: 1 }}
              animate={kept ? { opacity: 1, scale: 1 } : { opacity: 0.15, scale: 0.75 }}
              transition={{ delay: 0.3 + i * 0.05, duration: 0.4 }}
              className={cn(CELL, kept ? KEEP : DROP)}
            >
              {kept ? bit : '·'}
            </motion.span>
          )
        })}
      </Row>
    ),
  },
  {
    label: 'Shared secret',
    detail: 'Two people hold it. Nobody else does.',
    render: () => (
      <Row>
        {BITS.filter((_, i) => BOB[i] === BASES[i]).map((bit, i) => (
          <Cell key={i} tone={KEEP} delay={i * 0.08}>
            {bit}
          </Cell>
        ))}
      </Row>
    ),
  },
]

const CYCLE_MS = 2600

export function ProtocolLoop({ className }: { className?: string }) {
  const [index, advance] = useReducer((n: number) => (n + 1) % STAGES.length, 0)
  const still = useReducedMotion()

  useEffect(() => {
    // Reduced motion still cycles — the sequence *is* the content, and freezing
    // it on one frame would withhold the explanation rather than calm it down.
    // Only the per-cell entrance animations are what someone was objecting to.
    const timer = setInterval(advance, still ? CYCLE_MS * 1.8 : CYCLE_MS)
    return () => clearInterval(timer)
  }, [still])

  const stage = STAGES[index] as Stage

  return (
    <div
      className={cn('pointer-events-none flex flex-col items-center gap-3', className)}
      aria-hidden
    >
      <div className="flex h-[76px] items-center justify-center">
        <AnimatePresence mode="wait">
          <motion.div
            key={index}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="flex w-full justify-center"
          >
            {stage.render(index)}
          </motion.div>
        </AnimatePresence>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={index}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.35 }}
          className="text-center"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-quantum-bright">
            {stage.label}
          </p>
          <p className="mt-1 text-[11.5px] text-ink-mute">{stage.detail}</p>
        </motion.div>
      </AnimatePresence>

      {/* Progress through the cycle, so the loop reads as a sequence with a
          beginning rather than eight unrelated flashes. */}
      <div className="flex gap-1">
        {STAGES.map((s, i) => (
          <span
            key={s.label}
            className={cn(
              'h-0.5 rounded-full transition-all duration-500',
              i === index ? 'w-5 bg-quantum-bright' : 'w-2 bg-ink/15',
            )}
          />
        ))}
      </div>
    </div>
  )
}
