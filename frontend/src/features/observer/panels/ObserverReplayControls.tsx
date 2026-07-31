/**
 * Region 7 — Replay Controls.
 *
 * Pause/resume/stop/speed reuse `useSocket()` exactly like `ReplayPage.tsx`
 * does today. The scrub slider pins `cursor` (an index into every recorded
 * photon), which `ObserverCommandCenter` turns into a reconstructed snapshot
 * via `reconstructSnapshotAt` and threads through `ObserverSnapshotProvider` —
 * every panel reading through `useObserverSim` moves together, not just this
 * strip.
 */

import { Pause, Play, Radio, RotateCcw, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Slider, Tooltip } from '@/components/ui/controls'
import { Eyebrow } from '@/components/ui/panel'
import { useSocket } from '@/store/SocketContext'
import { useSim, selectCounters, selectSpeed, selectStatus } from '@/store/useSimulation'
import { cn } from '@/lib/utils'

const SPEEDS = [0.25, 0.5, 1, 2, 4] as const

export function ObserverReplayControls({
  cursor,
  onCursorChange,
}: {
  cursor: number | null
  onCursorChange: (cursor: number | null) => void
}) {
  const { pause, resume, stop, setSpeed } = useSocket()
  const status = useSim(selectStatus)
  const speed = useSim(selectSpeed)
  // Always the true live count — the slider's range must track the real run
  // regardless of where the pin currently sits.
  const sent = useSim(selectCounters).sent
  const maxCursor = Math.max(0, sent - 1)

  const running = status === 'running'
  const paused = status === 'paused'
  const pinned = cursor !== null
  const position = pinned ? cursor : maxCursor

  return (
    <div className="glass flex flex-wrap items-center gap-3 rounded-2xl px-4 py-2.5">
      <div className="flex items-center gap-1">
        <Tooltip content={running ? 'Pause' : 'Resume'}>
          <Button
            variant="secondary"
            size="icon-sm"
            disabled={!running && !paused}
            onClick={running ? pause : resume}
            aria-label={running ? 'Pause' : 'Resume'}
          >
            {running ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          </Button>
        </Tooltip>
        <Tooltip content="Stop the transmission">
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!running && !paused}
            onClick={stop}
            aria-label="Stop"
          >
            <Square className="size-3" />
          </Button>
        </Tooltip>
      </div>

      <div className="flex items-center gap-1 rounded-lg border border-ink/8 bg-ink/[0.03] p-0.5">
        {SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSpeed(s)}
            className={cn(
              'tabular rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors',
              Math.abs(speed - s) < 0.01
                ? 'bg-quantum/20 text-quantum-bright'
                : 'text-ink-mute hover:text-ink-soft',
            )}
          >
            {s}×
          </button>
        ))}
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <Eyebrow className="shrink-0">Replay</Eyebrow>
        <Slider
          className="flex-1"
          value={[position]}
          min={0}
          max={maxCursor}
          step={1}
          disabled={maxCursor === 0}
          onValueChange={([v]) => onCursorChange(v === undefined || v >= maxCursor ? null : v)}
        />
        <span className="tabular w-[86px] shrink-0 text-right text-[10px] text-ink-faint">
          photon {position + 1} / {maxCursor + 1}
        </span>
      </div>

      {pinned ? (
        <Button
          variant="outline"
          size="sm"
          className="h-7 shrink-0 px-2.5 text-[10.5px]"
          onClick={() => onCursorChange(null)}
        >
          <Radio className="size-3" />
          Follow live
        </Button>
      ) : (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-nominal/30 bg-nominal/10 px-2 py-1 text-[9.5px] font-semibold tracking-[0.1em] text-nominal uppercase">
          <span className="size-1.5 animate-[breathe_2.4s_ease-in-out_infinite] rounded-full bg-nominal" />
          Live
        </span>
      )}

      <Tooltip content="Jump to the start">
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={maxCursor === 0}
          onClick={() => onCursorChange(0)}
          aria-label="Jump to start"
        >
          <RotateCcw className="size-3.5" />
        </Button>
      </Tooltip>
    </div>
  )
}
