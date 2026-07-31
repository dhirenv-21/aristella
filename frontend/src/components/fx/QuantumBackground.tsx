import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'

interface Props {
  className?: string
  /** 0..1 — how energetic the field looks. Rises with threat level. */
  intensity?: number
  hue?: 'calm' | 'alert'
}

/**
 * Interference-pattern backdrop: a handful of superposed wavefunctions drifting
 * at different phase velocities. Rendered on a canvas at low opacity so it
 * never competes with the data, and it idles when the tab is hidden.
 */
export function QuantumBackground({ className, intensity = 0.5, hue = 'calm' }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const intensityRef = useRef(intensity)
  const hueRef = useRef(hue)

  intensityRef.current = intensity
  hueRef.current = hue

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d', { alpha: true })
    if (!ctx) return

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let width = 0
    let height = 0
    let dpr = 1
    let raf = 0
    let t = 0

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    // Each wave is a (amplitude, wavelength, phase velocity, vertical anchor).
    const waves = [
      { amp: 26, len: 0.0062, vel: 0.42, y: 0.32, w: 1.1 },
      { amp: 18, len: 0.0091, vel: -0.31, y: 0.46, w: 0.9 },
      { amp: 34, len: 0.0043, vel: 0.24, y: 0.58, w: 1.3 },
      { amp: 14, len: 0.0128, vel: -0.53, y: 0.71, w: 0.75 },
      { amp: 22, len: 0.0074, vel: 0.36, y: 0.85, w: 1.0 },
    ]

    // Only the meaningful hues appear, even in the ambient field.
    const palettes = {
      calm: ['59,130,246', '139,92,246', '59,130,246'],
      alert: ['239,68,68', '245,158,11', '59,130,246'],
    }

    const draw = () => {
      ctx.clearRect(0, 0, width, height)
      const k = intensityRef.current
      const colours = palettes[hueRef.current]

      waves.forEach((wave, i) => {
        const colour = colours[i % colours.length]
        ctx.beginPath()
        ctx.lineWidth = wave.w
        ctx.strokeStyle = `rgba(${colour}, ${0.05 + k * 0.09})`

        const baseY = height * wave.y
        const amp = wave.amp * (0.6 + k * 0.8)
        // Step of 6px keeps this cheap even on a 4K display.
        for (let x = 0; x <= width; x += 6) {
          const phase = x * wave.len + t * wave.vel
          // Two superposed components produce a slow beat envelope.
          const y =
            baseY +
            Math.sin(phase) * amp +
            Math.sin(phase * 0.47 + t * 0.19) * amp * 0.45
          if (x === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
      })

      t += reduced ? 0 : 0.0075
      raf = requestAnimationFrame(draw)
    }

    const onVisibility = () => {
      cancelAnimationFrame(raf)
      if (!document.hidden) raf = requestAnimationFrame(draw)
    }

    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    raf = requestAnimationFrame(draw)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return (
    <div className={cn('pointer-events-none fixed inset-0 -z-10 overflow-hidden', className)}>
      {/* Deep field. Two cool washes only — the backdrop sets depth, it does not
          compete for attention with anything carrying data. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            hue === 'alert'
              ? 'radial-gradient(110% 75% at 20% 0%, rgba(239,68,68,0.07), transparent 58%), radial-gradient(95% 70% at 85% 12%, rgba(59,130,246,0.05), transparent 62%)'
              : 'radial-gradient(110% 75% at 20% 0%, rgba(59,130,246,0.055), transparent 58%), radial-gradient(95% 70% at 85% 12%, rgba(139,92,246,0.045), transparent 62%)',
        }}
      />
      {/* Engineering grid */}
      <div className="grid-field absolute inset-0 opacity-30" />
      {/* Interference waves */}
      <canvas ref={canvasRef} className="absolute inset-0 size-full opacity-40" />
      {/* A single slow drift, low enough to read as depth rather than motion. */}
      <div
        className="animate-[float_22s_ease-in-out_infinite] absolute -top-32 left-[14%] size-[30rem] rounded-full opacity-25 blur-[130px]"
        style={{
          background:
            hue === 'alert'
              ? 'radial-gradient(circle, rgba(239,68,68,0.35), transparent 70%)'
              : 'radial-gradient(circle, rgba(59,130,246,0.32), transparent 70%)',
        }}
      />
      {/* Vignette keeps the eye on the centre of the console. Built from the
          theme's own void token (not a hardcoded dark RGB) so it turns into a
          soft light wash in the light theme instead of shading the corners
          toward near-black under every glass panel. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(100% 80% at 50% 45%, transparent 45%, color-mix(in oklab, var(--color-void) 62%, transparent) 88%, color-mix(in oklab, var(--color-void) 92%, transparent) 100%)',
        }}
      />
    </div>
  )
}
