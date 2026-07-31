import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import {
  BASIS_SYMBOL,
  TONE_CLASS,
  TONE_LABEL,
  polarisationAngle,
  stateLabel,
  type PhotonTone,
} from './polarisation'

interface PhotonGlyphProps {
  bit: number | null
  basis: number | null
  tone?: PhotonTone
  size?: number
  /** Draw the ring but leave the polarisation unknown — Eve's view of a photon. */
  unknown?: boolean
  className?: string
  title?: string
}

/**
 * A single photon, drawn as its actual polarisation.
 *
 * The bar through the middle sits at the state's real angle: horizontal and
 * vertical for the rectilinear pair, 45° and 135° for the diagonal one. Two
 * photons of the same basis are parallel; two of different bases sit 45° apart,
 * which is the geometric reason a mismatched measurement is a coin flip.
 *
 * When `unknown`, the bar is replaced by a faint ring — the honest picture of a
 * photon nobody has measured yet, which is exactly what Eve sees.
 */
export function PhotonGlyph({
  bit,
  basis,
  tone = 'pending',
  size = 26,
  unknown = false,
  className,
  title,
}: PhotonGlyphProps) {
  const known = bit !== null && basis !== null && !unknown
  const angle = known ? polarisationAngle(bit, basis) : 0
  const radius = size / 2
  const arm = size * 0.34

  const label = known
    ? `${stateLabel(bit, basis)} in the ${BASIS_SYMBOL[basis]} basis — ${TONE_LABEL[tone]}`
    : `Unmeasured photon — ${TONE_LABEL[tone]}`

  const glowStyle =
    tone === 'flight' ? { filter: 'drop-shadow(0 0 3px rgba(59,130,246,0.4))' }
    : tone === 'intercepted' ? { filter: 'drop-shadow(0 0 3px rgba(239,68,68,0.4))' }
    : tone === 'kept' ? { filter: 'drop-shadow(0 0 3px rgba(16,185,129,0.4))' }
    : {}

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      className={cn('shrink-0', TONE_CLASS[tone], className)}
      style={glowStyle}
    >
      <title>{title ?? label}</title>
      {/* Halo — the photon's presence, independent of what it encodes. */}
      <motion.circle
        cx={radius}
        cy={radius}
        r={radius - 1.5}
        fill="currentColor"
        fillOpacity={0.1}
        stroke="currentColor"
        strokeOpacity={known ? 0.45 : 0.22}
        strokeWidth={1}
        strokeDasharray={known ? undefined : '2 2.5'}
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 400, damping: 20 }}
        style={{ transformOrigin: `${radius}px ${radius}px` }}
      />
      {known ? (
        <motion.line
          // Re-keying on the angle lets the bar rotate into place when a basis
          // is toggled, so the change reads as the photon turning rather than
          // as one glyph being swapped for another.
          x1={radius - arm}
          y1={radius}
          x2={radius + arm}
          y2={radius}
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, rotate: -angle }}
          transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1], opacity: { delay: 0.15 } }}
          style={{ transformOrigin: `${radius}px ${radius}px` }}
        />
      ) : (
        <motion.circle
          cx={radius}
          cy={radius}
          r={1.6}
          fill="currentColor"
          fillOpacity={0.6}
          animate={{ opacity: [0.4, 0.8, 0.4], scale: [0.8, 1.1, 0.8] }}
          transition={{ repeat: Infinity, duration: 2 }}
          style={{ transformOrigin: `${radius}px ${radius}px` }}
        />
      )}
    </svg>
  )
}

/**
 * The legend. Colour carries meaning here, so it has to be stated somewhere —
 * and every entry pairs its colour with an angle, so the mapping survives for
 * anyone who cannot separate the hues.
 */
export function PhotonLegend({ className }: { className?: string }) {
  const entries: { tone: PhotonTone; bit: number; basis: number; label: string }[] = [
    { tone: 'rectilinear', bit: 0, basis: 0, label: '+ basis' },
    { tone: 'diagonal', bit: 0, basis: 1, label: '× basis' },
    { tone: 'kept', bit: 1, basis: 0, label: 'Kept' },
    { tone: 'discarded', bit: 1, basis: 1, label: 'Discarded' },
    { tone: 'intercepted', bit: 0, basis: 0, label: 'Intercepted' },
    { tone: 'error', bit: 1, basis: 0, label: 'Error' },
  ]

  return (
    <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-2', className)}>
      {entries.map((entry) => (
        <span key={entry.label} className="flex items-center gap-1.5">
          <PhotonGlyph bit={entry.bit} basis={entry.basis} tone={entry.tone} size={16} />
          <span className="text-[10px] text-ink-faint">{entry.label}</span>
        </span>
      ))}
    </div>
  )
}
