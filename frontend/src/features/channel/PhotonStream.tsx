import { useEffect, useRef, useState } from 'react'
import { simulationStore, type FlightPhoton } from '@/store/simulationStore'
import { cn } from '@/lib/utils'

function getStateLabel(basis: number, bit: number) {
  if (basis === 0) return bit === 0 ? '|0⟩' : '|1⟩'
  return bit === 0 ? '|+⟩' : '|−⟩'
}

interface Props {
  className?: string
  /** Draw Eve's interception station between the endpoints. */
  eveActive: boolean
  /** Playback multiplier from the run controls. */
  speed?: number
}

const ALICE_X = 0.085
const EVE_X = 0.5
const BOB_X = 0.915

/** Expanding ring used for interception and detection events. */
interface Ripple {
  x: number
  y: number
  r: number
  life: number
  colour: string
  width: number
}

/**
 * The optical bench.
 *
 * Reads `simulationStore.flight` directly inside its own rAF loop — the store
 * mutates those particles in place, so a 2048-photon burst renders at 60fps
 * without a single React re-render.
 *
 * Every visual carries meaning:
 *   · the polarisation bar shows the photon's actual basis and bit
 *   · a soft halo means the state is intact
 *   · a red flash at Eve's bench means that photon was measured in transit
 *   · scatter — a lateral wobble and a dimmed core — means the receiving basis
 *     disagreed, so the measurement result is a coin flip
 *   · at Bob's detector the polarisation rotates onto his measurement axis
 */
export function PhotonStream({ className, eveActive, speed = 1 }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)
  const eveRef = useRef(eveActive)
  const speedRef = useRef(speed)
  eveRef.current = eveActive
  speedRef.current = speed

  const [hoveredPhoton, setHoveredPhoton] = useState<FlightPhoton | null>(null)

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const mx = e.nativeEvent.offsetX
    const my = e.nativeEvent.offsetY

    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const span = (BOB_X - ALICE_X) * w
    const startX = ALICE_X * w
    const y = h / 2
    
    let found: FlightPhoton | null = null
    const flight = simulationStore.flight
    for (let i = 0; i < flight.length; i++) {
      const p = flight[i] as FlightPhoton
      const px = startX + span * p.t
      const dx = px - mx
      const dy = y - my
      if (dx * dx + dy * dy < 144) {
        found = p
        break
      }
    }
    
    setHoveredPhoton(prev => prev === found ? prev : found)

    if (tooltipRef.current && found) {
      tooltipRef.current.style.left = `${mx + 15}px`
      tooltipRef.current.style.top = `${my + 15}px`
    }
  }

  const handleMouseLeave = () => {
    setHoveredPhoton(null)
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let w = 0
    let h = 0
    let raf = 0
    let last = performance.now()
    let t = 0
    const ripples: Ripple[] = []

    const noise = Array.from({ length: 8 }, () => ({
      x: Math.random(),
      yOffset: (Math.random() - 0.5) * 12,
      speed: 0.02 + Math.random() * 0.04,
      size: 0.8 + Math.random() * 1.2,
      opacity: 0.05 + Math.random() * 0.15,
    }))

    const resize = (): void => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = Math.max(1, Math.floor(w * dpr))
      canvas.height = Math.max(1, Math.floor(h * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    /**
     * Colour encodes outcome, drawn from the five-hue system:
     *   purple  quantum state in flight     red     intercepted or errored
     *   green   measured, bases agreed      neutral discarded or lost
     */
    const colourOf = (p: FlightPhoton): string => {
      if (p.lost) return '106,116,136'
      if (p.error) return '239,68,68'
      if (p.intercepted && !p.passive) return '239,68,68'
      if (p.intercepted && p.passive) return '245,158,11'
      if (p.matched === true) return '16,185,129'
      if (p.matched === false) return '106,116,136'
      return p.basis === 0 ? '59,130,246' : '139,92,246'
    }

    const drawFibre = (): void => {
      const y = h / 2

      // Cladding — a wide, very low-alpha wash that reads as a guide, not a bar.
      ctx.beginPath()
      ctx.moveTo(w * ALICE_X, y)
      ctx.lineTo(w * BOB_X, y)
      ctx.strokeStyle = eveRef.current
        ? 'rgba(239,68,68,0.035)'
        : 'rgba(59,130,246,0.035)'
      ctx.lineWidth = 20
      ctx.stroke()

      // Core
      const gradient = ctx.createLinearGradient(w * ALICE_X, 0, w * BOB_X, 0)
      gradient.addColorStop(0, 'rgba(59,130,246,0.30)')
      gradient.addColorStop(
        0.5,
        eveRef.current ? 'rgba(239,68,68,0.28)' : 'rgba(139,92,246,0.20)',
      )
      gradient.addColorStop(1, 'rgba(16,185,129,0.30)')
      ctx.beginPath()
      ctx.moveTo(w * ALICE_X, y)
      ctx.lineTo(w * BOB_X, y)
      ctx.strokeStyle = gradient
      ctx.lineWidth = 1.25
      ctx.stroke()

      // Slow directional drift so an idle fibre still reads as energised.
      ctx.setLineDash([1.5, 30])
      ctx.lineDashOffset = -t * 22
      ctx.beginPath()
      ctx.moveTo(w * ALICE_X, y)
      ctx.lineTo(w * BOB_X, y)
      ctx.strokeStyle = 'rgba(232,236,244,0.10)'
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.setLineDash([])
    }

    const drawStation = (
      x: number,
      label: string,
      colour: string,
      sub: string,
    ): void => {
      const y = h / 2
      const px = w * x

      // Outer aperture
      ctx.beginPath()
      ctx.arc(px, y, 13, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(${colour},0.06)`
      ctx.fill()
      ctx.strokeStyle = `rgba(${colour},0.40)`
      ctx.lineWidth = 1
      ctx.stroke()

      // A single slow breath — alive, never blinking.
      const breath = 0.5 + 0.5 * Math.sin(t * 1.1)
      ctx.beginPath()
      ctx.arc(px, y, 13 + breath * 4, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(${colour},${0.10 * (1 - breath)})`
      ctx.lineWidth = 1
      ctx.stroke()

      // Core
      ctx.beginPath()
      ctx.arc(px, y, 3, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(${colour},0.9)`
      ctx.shadowBlur = 8
      ctx.shadowColor = `rgba(${colour},0.5)`
      ctx.fill()
      ctx.shadowBlur = 0

      ctx.textAlign = 'center'
      ctx.font =
        '500 10px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif'
      ctx.fillStyle = `rgba(${colour},0.85)`
      ctx.fillText(label, px, y - 26)
      ctx.font = '400 8.5px ui-monospace, Menlo, Consolas, monospace'
      ctx.fillStyle = 'rgba(106,116,136,0.85)'
      ctx.fillText(sub, px, y + 32)
    }

    const draw = (now: number): void => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      t += dt
      ctx.clearRect(0, 0, w, h)

      drawFibre()

      const flight = simulationStore.flight
      const y = h / 2
      const span = (BOB_X - ALICE_X) * w
      const startX = ALICE_X * w

      noise.forEach(n => {
        n.x += dt * n.speed
        if (n.x > 1) {
          n.x = 0
          n.yOffset = (Math.random() - 0.5) * 12
        }
        const nx = startX + span * n.x
        ctx.beginPath()
        ctx.arc(nx, y + n.yOffset, n.size, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255,255,255,${n.opacity})`
        ctx.fill()
      })

      for (let i = flight.length - 1; i >= 0; i--) {
        const p = flight[i] as FlightPhoton
        // Deliberately unhurried: a photon should take about two seconds to
        // cross so the eye can follow an individual one.
        if (!reduced) p.t += dt * p.speed * 0.55 * Math.min(3, speedRef.current)

        const colour = colourOf(p)
        const x = startX + span * p.t
        const stopAt = p.lost ? EVE_X + 0.06 : 1

        if (p.t >= stopAt || p.t >= 1) {
          simulationStore.retire(p)
          if (!p.lost) {
            // Detection event at Bob's aperture.
            ripples.push({
              x: BOB_X * w,
              y,
              r: 4,
              life: 1.5,
              colour,
              width: 1.1,
            })
            // Brief flash
            ripples.push({
              x: BOB_X * w,
              y,
              r: 2,
              life: 0.6,
              colour,
              width: 4,
            })
          }
          continue
        }

        // --- interception -------------------------------------------------
        if (p.intercepted && !p.flashed && x >= EVE_X * w - 3 && eveRef.current) {
          p.flashed = true
          ripples.push({
            x: EVE_X * w,
            y,
            r: 3,
            life: 1,
            colour: p.passive ? '245,158,11' : '239,68,68',
            width: 1.6,
          })
        }

        // --- scattering ---------------------------------------------------
        // A basis disagreement leaves the photon in a superposition of the
        // detector's eigenstates; show that as an unsettled, lower-amplitude
        // trajectory rather than a clean line.
        const scattered = p.matched === false || (p.intercepted && !p.passive && p.flashed)
        const scatter = scattered ? Math.sin(t * 11 + p.index * 2.3) * 2.4 : 0
        const drift = Math.sin(t * 1.6 + p.index) * 0.7

        // --- polarisation -------------------------------------------------
        // In flight the bar sits on Alice's preparation axis. Approaching Bob it
        // rotates onto his measurement axis — the physical act of measuring.
        const aliceAngle = p.basis === 0 ? (p.bit ? Math.PI / 2 : 0) : p.bit ? -Math.PI / 4 : Math.PI / 4
        const bobBasis = p.bobBasis
        const bobAngle =
          bobBasis === null
            ? aliceAngle
            : bobBasis === 0
              ? p.bobBit
                ? Math.PI / 2
                : 0
              : p.bobBit
                ? -Math.PI / 4
                : Math.PI / 4

        // Rotation happens over the last 18% of the crossing.
        const measureT = Math.max(0, Math.min(1, (p.t - 0.82) / 0.18))
        const eased = measureT * measureT * (3 - 2 * measureT)
        let delta = bobAngle - aliceAngle
        if (delta > Math.PI / 2) delta -= Math.PI
        if (delta < -Math.PI / 2) delta += Math.PI
        const angle = aliceAngle + delta * eased

        const len = scattered ? 5 : 6.5
        const alpha = p.lost ? 0.25 : (scattered ? 0.55 : 0.95)

        ctx.save()
        ctx.translate(x, y + drift + scatter)
        ctx.rotate(angle)

        // Wake — short, and only while the state is still coherent.
        if (!scattered && !p.lost) {
          ctx.beginPath()
          ctx.moveTo(-14, 0)
          ctx.lineTo(0, 0)
          const wake = ctx.createLinearGradient(-14, 0, 0, 0)
          wake.addColorStop(0, `rgba(${colour},0)`)
          wake.addColorStop(1, `rgba(${colour},0.30)`)
          ctx.strokeStyle = wake
          ctx.lineWidth = 1
          ctx.stroke()
        }

        // Polarisation axis
        ctx.beginPath()
        ctx.moveTo(0, -len)
        ctx.lineTo(0, len)
        ctx.strokeStyle = `rgba(${colour},${alpha})`
        ctx.lineWidth = 1.5
        ctx.lineCap = 'round'
        ctx.stroke()

        // Quantum core with a soft halo — intact states glow, scattered ones don't.
        ctx.beginPath()
        ctx.arc(0, 0, 2.2, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${colour},${alpha})`
        if (!scattered && !p.lost) {
          ctx.shadowBlur = 9
          ctx.shadowColor = `rgba(${colour},0.55)`
        }
        ctx.fill()
        ctx.shadowBlur = 0
        
        if (p.intercepted) {
          ctx.beginPath()
          ctx.arc(0, 0, 4, 0, Math.PI * 2)
          ctx.strokeStyle = `rgba(239,68,68,0.7)`
          ctx.lineWidth = 1
          ctx.stroke()
          
          ctx.beginPath()
          ctx.arc(0, 0, 6, 0, Math.PI * 2)
          ctx.strokeStyle = `rgba(239,68,68,0.3)`
          ctx.lineWidth = 0.5
          ctx.stroke()
        }

        ctx.restore()
      }

      // --- ripples --------------------------------------------------------
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i] as Ripple
        // Slower expansion and a longer fade reads as an instrument responding,
        // not a UI effect firing.
        r.r += dt * 57
        r.life -= dt * 1.2
        if (r.life <= 0) {
          ripples.splice(i, 1)
          continue
        }
        ctx.beginPath()
        ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(${r.colour},${Math.min(1, r.life * 0.8)})`
        ctx.lineWidth = r.width
        ctx.stroke()
      }

      // --- stations -------------------------------------------------------
      drawStation(ALICE_X, 'ALICE', '59,130,246', 'prepare')
      if (eveRef.current) {
        drawStation(EVE_X, 'EVE', '239,68,68', 'intercept')
        ctx.setLineDash([2, 5])
        ctx.beginPath()
        ctx.moveTo(EVE_X * w, h / 2 + 13)
        ctx.lineTo(EVE_X * w, h / 2 + 13 + Math.min(34, h * 0.16))
        ctx.strokeStyle = 'rgba(239,68,68,0.32)'
        ctx.lineWidth = 1
        ctx.stroke()
        ctx.setLineDash([])
      }
      drawStation(BOB_X, 'BOB', '16,185,129', 'measure')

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

  return (
    <div
      className={cn('relative size-full', className)}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <canvas
        ref={canvasRef}
        className="size-full"
        role="img"
        aria-label="Live photon transmission between Alice and Bob"
      />
      {hoveredPhoton && (
        <div
          ref={tooltipRef}
          className="absolute bg-void/90 backdrop-blur-sm border border-ink/15 rounded-lg px-3 py-2 text-[10px] font-mono text-ink-soft shadow-xl pointer-events-none z-50"
        >
          <div className="font-bold text-ink mb-1">Photon #{hoveredPhoton.index}</div>
          <div>Basis: {hoveredPhoton.basis === 0 ? '+' : '×'}</div>
          <div>State: {getStateLabel(hoveredPhoton.basis, hoveredPhoton.bit)}</div>
          {hoveredPhoton.intercepted && (
            <div className="text-red-500 mt-1">⚠ Intercepted by Eve</div>
          )}
          {hoveredPhoton.bobBasis !== null && (
            <div className="text-emerald-500 mt-1">Measured: {hoveredPhoton.bobBit}</div>
          )}
        </div>
      )}
    </div>
  )
}
