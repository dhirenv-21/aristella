import { useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/controls'
import { Eyebrow } from '@/components/ui/panel'
import { simulationStore, type FlightPhoton } from '@/store/simulationStore'
import { useSim, selectSpeed, selectStatus, selectProgress } from '@/store/useSimulation'
import { cn } from '@/lib/utils'
import type { CircuitPhoton } from '@/features/circuit/QuantumCircuit'

const SPEEDS = [0.25, 0.5, 1, 2, 4] as const

export interface ReplayTimelineProps {
  onInspect: (photon: CircuitPhoton | null) => void
  onPause: () => void
  onResume: () => void
  onStop: () => void
  onReplay: () => void
  canControl: boolean
  className?: string
  onSpeed: (speed: number) => void
}

/**
 * Photon-by-photon strip of everything that has landed so far.
 *
 * Painted on a canvas and driven by its own rAF loop: at 2048 photons a DOM
 * node per photon would cost more than the entire rest of the console.
 */
export function ReplayTimeline({
  onInspect,
  onPause,
  onResume,
  onStop,
  onReplay,
  onSpeed,
  canControl,
  className,
}: ReplayTimelineProps) {
  const status = useSim(selectStatus)
  const speed = useSim(selectSpeed)
  const progress = useSim(selectProgress)
  const landed = useSim((s) => s.landedCount)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [hovered, setHovered] = useState<number | null>(null)
  const hoveredRef = useRef<number | null>(null)
  hoveredRef.current = hovered

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf = 0
    let w = 0
    let h = 0

    const resize = (): void => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = Math.max(1, Math.floor(w * dpr))
      canvas.height = Math.max(1, Math.floor(h * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const draw = (): void => {
      ctx.clearRect(0, 0, w, h)
      const landed = simulationStore.landed
      if (landed.length === 0) {
        raf = requestAnimationFrame(draw)
        return
      }

      // Column width adapts so the whole run always fits the strip.
      const cw = Math.max(2, Math.min(9, w / Math.max(1, landed.length)))
      const gap = cw > 4 ? 1 : 0
      const barW = cw - gap
      const visible = Math.floor(w / cw)
      const from = Math.max(0, landed.length - visible)

      // Three separated tracks. The gaps matter: at ~2px per column the bands
      // merge into noise without them, and the reader can no longer tell which
      // row they are looking at.
      const gapY = 3
      const eveH = 3
      const rowH = (h - gapY * 3 - eveH) / 3

      const yEve = 0
      const yAlice = eveH + gapY
      const yBob = yAlice + rowH + gapY
      const yOut = yBob + rowH + gapY

      for (let i = from; i < landed.length; i++) {
        const p = landed[i] as FlightPhoton
        const x = (i - from) * cw

        // Track 0 — Eve's activity, kept as a thin rail above everything.
        if (p.intercepted) {
          ctx.fillStyle = p.passive ? 'rgba(245,158,11,0.95)' : 'rgba(239,68,68,1)'
          ctx.fillRect(x, yEve, barW, eveH)
        }

        // Track 1 — Alice's preparation basis.
        ctx.fillStyle = p.basis === 0 ? 'rgba(59,130,246,0.8)' : 'rgba(139,92,246,0.8)'
        ctx.fillRect(x, yAlice, barW, rowH)

        // Track 2 — Bob's measurement basis, dimmer so the pair reads as a
        // comparison rather than two competing series.
        ctx.fillStyle =
          p.bobBasis === null
            ? 'rgba(107,118,148,0.3)'
            : p.bobBasis === 0
              ? 'rgba(59,130,246,0.42)'
              : 'rgba(139,92,246,0.42)'
        ctx.fillRect(x, yBob, barW, rowH)

        // Track 3 — the outcome, the row a judge actually reads.
        ctx.fillStyle = p.lost
          ? 'rgba(107,118,148,0.45)'
          : p.error
            ? 'rgba(239,68,68,1)'
            : p.matched
              ? 'rgba(16,185,129,0.9)'
              : 'rgba(107,118,148,0.22)'
        ctx.fillRect(x, yOut, barW, rowH)

        if (hoveredRef.current === p.index) {
          ctx.strokeStyle = 'rgba(238,242,255,0.9)'
          ctx.lineWidth = 1
          ctx.strokeRect(x - 0.5, 0.5, barW + 1, h - 1)
        }
      }

      raf = requestAnimationFrame(draw)
    }

    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    raf = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
    }
  }, [])

  const pick = (clientX: number): FlightPhoton | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    const landed = simulationStore.landed
    if (landed.length === 0) return null
    const cw = Math.max(2, Math.min(9, rect.width / Math.max(1, landed.length)))
    const visible = Math.floor(rect.width / cw)
    const from = Math.max(0, landed.length - visible)
    const column = Math.floor((clientX - rect.left) / cw) + from
    return landed[column] ?? null
  }

  const running = status === 'running'
  const paused = status === 'paused'

  return (
    <div className={cn('flex flex-col gap-3 px-5 py-4', className)}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Tooltip content={running ? 'Pause playback' : 'Resume playback'}>
            <Button
              variant="secondary"
              size="icon-sm"
              disabled={!canControl || (!running && !paused)}
              onClick={running ? onPause : onResume}
              aria-label={running ? 'Pause' : 'Resume'}
            >
              {running ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            </Button>
          </Tooltip>
          <Tooltip content="Abort this transmission">
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={!canControl || (!running && !paused)}
              onClick={onStop}
              aria-label="Stop"
            >
              <Square className="size-3" />
            </Button>
          </Tooltip>
          <Tooltip content="Replay with the same seed and settings">
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={!canControl}
              onClick={onReplay}
              aria-label="Replay"
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </Tooltip>
        </div>

        <div className="ml-1 flex items-center gap-1 rounded-lg border border-ink/8 bg-ink/[0.03] p-0.5">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={!canControl}
              onClick={() => onSpeed(s)}
              className={cn(
                'tabular rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors disabled:opacity-40',
                Math.abs(speed - s) < 0.01
                  ? 'bg-quantum/20 text-quantum-bright'
                  : 'text-ink-mute hover:text-ink-soft',
              )}
            >
              {s}×
            </button>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-3">
          <span className="tabular text-[10px] text-ink-faint">
            {Math.round(progress * 100)}%
          </span>
          <div className="h-1 w-24 overflow-hidden rounded-full bg-ink/10">
            <div
              className="h-full rounded-full bg-quantum transition-[width] duration-200"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <Eyebrow>Photon replay · Eve / Alice basis / Bob basis / outcome</Eyebrow>
          <span className="tabular text-[9.5px] text-ink-faint">{landed} landed</span>
        </div>
        <canvas
          ref={canvasRef}
          className="h-16 w-full cursor-crosshair rounded-lg border border-ink/8 bg-ink/[0.02]"
          onMouseMove={(e) => {
            const photon = pick(e.clientX)
            setHovered(photon?.index ?? null)
            onInspect(
              photon
                ? {
                    index: photon.index,
                    bit: photon.bit,
                    basis: photon.basis,
                    bobBasis: photon.bobBasis,
                    bobBit: photon.bobBit,
                    intercepted: photon.intercepted,
                    matched: photon.matched,
                    error: photon.error,
                  }
                : null,
            )
          }}
          onMouseLeave={() => {
            setHovered(null)
            onInspect(null)
          }}
        />
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[9px] text-ink-faint">
          <Legend colour="bg-photon/60" label="rectilinear +" />
          <Legend colour="bg-entangle/60" label="diagonal ×" />
          <Legend colour="bg-nominal/80" label="sifted" />
          <Legend colour="bg-critical" label="bit error" />
          <Legend colour="bg-eve" label="Eve active" />
          <Legend colour="bg-elevated" label="passive tap" />
        </div>
      </div>
    </div>
  )
}

function Legend({ colour, label }: { colour: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className={cn('size-1.5 rounded-[2px]', colour)} />
      {label}
    </span>
  )
}
