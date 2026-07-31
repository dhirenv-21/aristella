import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronLeft, ChevronRight, Lock, Radio } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/controls'
import { STAGES } from '@/protocol/stages'
import { cn } from '@/lib/utils'
import {
  protocolStore,
  useProtocol,
  shallow,
  selectInspecting,
  selectPinned,
  selectStageStatuses,
} from '@/store/useProtocol'
import { StageDetail } from './StageDetail'

/**
 * The protocol as a walkable timeline.
 *
 * The rail follows the live frontier by default. Clicking any completed stage
 * pins the inspector there so an operator can go back and study what happened,
 * without stopping the transmission behind it.
 */
export function ProtocolTimeline({ className }: { className?: string }) {
  const statuses = useProtocol(selectStageStatuses, shallow)
  const inspecting = useProtocol(selectInspecting)
  const pinned = useProtocol(selectPinned)
  const state = useProtocol((v) => v.state)

  const railRef = useRef<HTMLDivElement>(null)
  const activeRef = useRef<HTMLButtonElement>(null)

  // Keep the inspected node in view as the protocol advances.
  useEffect(() => {
    activeRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'center',
    })
  }, [inspecting])

  const completed = STAGES.filter((s) => statuses[s.id] === 'completed').length

  return (
    <div className={cn('flex h-full min-h-0 flex-col gap-3', className)}>
      {/* ── Header ────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Previous stage"
            onClick={() => protocolStore.step(-1)}
          >
            <ChevronLeft className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Next stage"
            onClick={() => protocolStore.step(1)}
          >
            <ChevronRight className="size-3.5" />
          </Button>
        </div>

        <span className="tabular text-[10px] text-ink-faint">
          {completed} / {STAGES.length} stages complete
        </span>

        <div className="ml-auto flex items-center gap-2">
          {pinned ? (
            <Button
              variant="outline"
              size="sm"
              className="h-6 px-2 text-[10px]"
              onClick={() => protocolStore.inspect(null)}
            >
              <Radio className="size-3" />
              Follow live
            </Button>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-nominal/30 bg-nominal/10 px-2 py-0.5 text-[9.5px] font-semibold tracking-[0.1em] text-nominal uppercase">
              <span className="size-1.5 animate-[breathe_2.4s_ease-in-out_infinite] rounded-full bg-nominal" />
              Live
            </span>
          )}
        </div>
      </div>

      {/* ── Stage rail ────────────────────────────────────────────── */}
      <div
        ref={railRef}
        className="relative flex shrink-0 gap-0 overflow-x-auto pb-1.5"
      >
        {STAGES.map((stage, i) => {
          const status = statuses[stage.id]
          const isInspecting = inspecting === stage.id
          const isLast = i === STAGES.length - 1

          return (
            <div key={stage.id} className="flex shrink-0 items-center">
              <Tooltip content={stage.label}>
                <button
                  ref={isInspecting ? activeRef : undefined}
                  type="button"
                  disabled={status === 'locked'}
                  onClick={() => protocolStore.inspect(stage.id)}
                  aria-current={isInspecting ? 'step' : undefined}
                  className={cn(
                    'group relative grid size-7 place-items-center rounded-lg border text-[10px] font-semibold transition-all duration-300 ease-[var(--ease-out-quantum)]',
                    status === 'completed' &&
                      'border-nominal/40 bg-nominal/12 text-nominal hover:border-nominal/70',
                    status === 'active' &&
                      'border-quantum/60 bg-quantum/15 text-quantum-bright shadow-[0_0_18px_-4px_rgba(59,130,246,0.45)]',
                    status === 'locked' &&
                      'cursor-not-allowed border-ink/8 bg-ink/[0.02] text-ink-faint',
                    isInspecting && 'ring-2 ring-quantum/50 ring-offset-2 ring-offset-abyss',
                  )}
                >
                  {status === 'completed' ? (
                    <Check className="size-3.5" />
                  ) : status === 'locked' ? (
                    <Lock className="size-2.5" />
                  ) : (
                    <span className="tabular">{i + 1}</span>
                  )}

                  {status === 'active' && (
                    <span className="absolute inset-0 animate-[pulse-ring_2.4s_var(--ease-out-quantum)_infinite] rounded-lg border border-quantum/50" />
                  )}
                </button>
              </Tooltip>

              {/* Connector */}
              {!isLast && (
                <div className="relative h-px w-5 bg-ink/10">
                  <motion.div
                    className="absolute inset-y-0 left-0 bg-nominal/60"
                    initial={{ width: 0 }}
                    animate={{ width: status === 'completed' ? '100%' : '0%' }}
                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  />
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* ── Stage detail ──────────────────────────────────────────── */}
      <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-ink/8 bg-ink/[0.02] p-4">
        <AnimatePresence mode="wait">
          <StageDetail key={inspecting} stage={inspecting} state={state} />
        </AnimatePresence>
      </div>
    </div>
  )
}
