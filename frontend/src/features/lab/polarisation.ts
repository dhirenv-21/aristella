/**
 * How a photon looks, and why.
 *
 * BB84 uses four polarisation states drawn from two bases. The whole protocol
 * turns on the fact that measuring a diagonal photon through a rectilinear
 * filter destroys it, so the interface has to make "which basis" the most
 * legible thing on screen — more legible than the bit it carries.
 *
 * Colour therefore encodes basis and outcome, never decoration, and every
 * colour is paired with a distinct polarisation *angle*, so the states stay
 * distinguishable without relying on colour at all.
 */

export const RECTILINEAR = 0
export const DIAGONAL = 1

export const BASIS_SYMBOL: Record<number, string> = {
  [RECTILINEAR]: '+',
  [DIAGONAL]: '×',
}

export const BASIS_NAME: Record<number, string> = {
  [RECTILINEAR]: 'Rectilinear',
  [DIAGONAL]: 'Diagonal',
}

/** The ket for a (bit, basis) pair — the same labels the engine emits. */
export function stateLabel(bit: number, basis: number): string {
  if (basis === RECTILINEAR) return bit === 1 ? '|1⟩' : '|0⟩'
  return bit === 1 ? '|−⟩' : '|+⟩'
}

/**
 * Polarisation angle in degrees, measured from horizontal.
 *
 * 0° and 90° are the rectilinear pair; 45° and 135° the diagonal one. The 45°
 * offset between bases is exactly what makes a wrong-basis measurement a coin
 * flip, so drawing the true angle is not stylistic — it is the explanation.
 */
export function polarisationAngle(bit: number, basis: number): number {
  if (basis === RECTILINEAR) return bit === 1 ? 90 : 0
  return bit === 1 ? 135 : 45
}

/** Arrow glyphs for compact rows where an SVG would be too heavy. */
export function polarisationArrow(bit: number, basis: number): string {
  if (basis === RECTILINEAR) return bit === 1 ? '↕' : '↔'
  return bit === 1 ? '↘' : '↗'
}

/**
 * What a photon is currently doing. Drives colour across every lab panel, so
 * a photon that is orange in the queue is orange in the comparison table.
 */
export type PhotonTone =
  | 'pending' // not yet prepared
  | 'rectilinear' // prepared in +
  | 'diagonal' // prepared in ×
  | 'flight' // crossing the channel
  | 'kept' // bases agreed, bit survives into the key
  | 'discarded' // bases disagreed, thrown away
  | 'intercepted' // Eve measured it
  | 'error' // kept, but the bits disagree
  | 'lost' // never reached the detector

export const TONE_CLASS: Record<PhotonTone, string> = {
  pending: 'text-ink-faint',
  rectilinear: 'text-quantum-bright',
  diagonal: 'text-photon',
  flight: 'text-quantum',
  kept: 'text-nominal',
  discarded: 'text-elevated',
  intercepted: 'text-eve',
  error: 'text-critical',
  lost: 'text-ink-faint',
}

export const TONE_LABEL: Record<PhotonTone, string> = {
  pending: 'Not yet prepared',
  rectilinear: 'Rectilinear basis (+)',
  diagonal: 'Diagonal basis (×)',
  flight: 'In the quantum channel',
  kept: 'Bases agreed — kept',
  discarded: 'Bases disagreed — discarded',
  intercepted: 'Intercepted by Eve',
  error: 'Kept, but the bits disagree',
  lost: 'Never reached the detector',
}
