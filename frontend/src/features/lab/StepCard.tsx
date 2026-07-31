import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronDown, Lock } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { useMode } from './ModeContext'
import { cn } from '@/lib/utils'

export type StepState = 'locked' | 'active' | 'done'

interface StepCardProps {
  step: number
  title: string
  /** Whose step this is. Drives the accent so a glance tells you if it's yours. */
  owner: 'alice' | 'bob' | 'eve' | 'both'
  state: StepState
  /** One line: what is happening. Always visible. */
  what: string
  /** Why the protocol needs it. Behind the "Why" disclosure. */
  why: string
  /** What Eve's interference does to this step, when it is worth saying. */
  underAttack?: string
  children?: ReactNode
  className?: string
}

const OWNER_STYLE = {
  alice: { text: 'text-alice', ring: 'border-alice/30', glow: 'ring-1 ring-alice/20 shadow-[0_0_20px_rgba(59,130,246,0.08)]', chip: 'alice' as const },
  bob: { text: 'text-bob', ring: 'border-bob/30', glow: 'ring-1 ring-bob/20 shadow-[0_0_20px_rgba(16,185,129,0.08)]', chip: 'bob' as const },
  eve: { text: 'text-eve', ring: 'border-eve/30', glow: 'ring-1 ring-eve/20 shadow-[0_0_20px_rgba(239,68,68,0.08)]', chip: 'eve' as const },
  both: { text: 'text-quantum', ring: 'border-quantum/30', glow: '', chip: 'quantum' as const },
}

const OWNER_LABEL = {
  alice: 'Alice',
  bob: 'Bob',
  eve: 'Eve',
  both: 'Alice + Bob',
}

/**
 * One protocol step.
 *
 * Locked steps stay on screen rather than being hidden, so the shape of the
 * whole protocol is visible from the first click — you can see there are eight
 * more things to do and roughly what they are. Hiding them would make the
 * laboratory feel shorter and teach less.
 *
 * "Why" is collapsed by default: available to anyone who wants it, silent for
 * anyone driving a demo.
 */
export function StepCard({
  step,
  title,
  owner,
  state,
  what,
  why,
  underAttack,
  children,
  className,
}: StepCardProps) {
  const { explainByDefault, explanationsAvailable } = useMode()
  const [open, setOpen] = useState(explainByDefault)
  const style = OWNER_STYLE[owner]

  return (
    <motion.section
      layout
      aria-current={state === 'active' ? 'step' : undefined}
      className={cn(
        'glass relative overflow-hidden rounded-2xl transition-colors duration-500',
        state === 'active' && cn('border', style.ring, style.glow),
        state === 'locked' && 'opacity-45',
        className,
      )}
    >
      <header className="flex items-start gap-3 border-b border-ink/8 px-4 py-3">
        <div
          className={cn(
            'mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg border text-[11px] font-semibold tabular',
            state === 'done'
              ? 'border-nominal/35 bg-nominal/10 text-nominal'
              : state === 'active'
                ? cn('border-current/30 bg-current/10', style.text)
                : 'border-ink/12 bg-ink/[0.03] text-ink-faint',
          )}
        >
          <AnimatePresence mode="wait" initial={false}>
            {state === 'done' ? (
              <motion.div key="done" initial={{ scale: 0 }} animate={{ scale: 1 }}>
                <Check className="size-3.5" />
              </motion.div>
            ) : state === 'locked' ? (
              <motion.div key="locked" initial={{ scale: 0 }} animate={{ scale: 1 }}>
                <Lock className="size-3" />
              </motion.div>
            ) : (
              <motion.div key="active" initial={{ scale: 0 }} animate={{ scale: 1 }}>
                {step}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[13px] font-semibold tracking-tight text-ink">{title}</h3>
            <Badge tone={style.chip} className="px-1.5 py-0">
              {OWNER_LABEL[owner]}
            </Badge>
          </div>
          {/* Challenge withholds the description too — being told what the step
              is would answer most of what it is asking. */}
          {explanationsAvailable && (
            <p className="mt-1 text-[11.5px] leading-relaxed text-ink-mute">{what}</p>
          )}

          {explanationsAvailable && (
            <motion.button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint transition-colors hover:text-ink-soft"
            >
              Why
              <ChevronDown
                className={cn('size-3 transition-transform duration-300', open && 'rotate-180')}
              />
            </motion.button>
          )}

          <AnimatePresence initial={false}>
            {open && explanationsAvailable && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                className="overflow-hidden"
              >
                <div className="mt-2 rounded-lg bg-ink/[0.03] p-3">
                  <p className="text-[11.5px] leading-relaxed text-ink-soft">
                    {why}
                  </p>
                  {underAttack && (
                    <p className="mt-2 border-l-2 border-eve/40 pl-3 text-[11.5px] leading-relaxed text-ink-soft">
                      <span className="font-semibold text-eve">If Eve interferes: </span>
                      {underAttack}
                    </p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>

      {children && state !== 'locked' && <div className="p-4">{children}</div>}
    </motion.section>
  )
}

/** Shown inside a step this station is not allowed to drive. */
export function NotYourStep({ owner }: { owner: 'alice' | 'bob' | 'eve' | 'both' }) {
  return (
    <p className="rounded-lg border border-ink/8 bg-ink/[0.03] px-3 py-2 text-[11px] leading-relaxed text-ink-mute">
      {OWNER_LABEL[owner]} drives this step. Your console is watching it happen —
      the backend refuses the call from here, so the split is real rather than a
      disabled button.
    </p>
  )
}
