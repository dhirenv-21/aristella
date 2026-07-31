/**
 * Photon model — creation, colour assignment, state transitions.
 */

import type { PhotonColour, PhotonStatus, ProtocolPhoton } from './types'

/**
 * Map a basis + bit combination to a quantum state label.
 *
 * Rectilinear basis (0): bit 0 → |0⟩, bit 1 → |1⟩
 * Diagonal basis (1):    bit 0 → |+⟩, bit 1 → |−⟩
 */
export function stateLabel(basis: number, bit: number): string {
  if (basis === 0) return bit === 0 ? '|0⟩' : '|1⟩'
  return bit === 0 ? '|+⟩' : '|−⟩'
}

/**
 * Assign a colour to a photon based on its state.
 *
 * |0⟩ → Blue, |1⟩ → Purple, |+⟩ → Green, |−⟩ → Orange
 * Error/intercepted → Red
 */
export function photonColour(
  label: string,
  status: PhotonStatus,
  intercepted: boolean,
): PhotonColour {
  if (status === 'error' || (intercepted && status !== 'pending')) return 'red'
  switch (label) {
    case '|0⟩': return 'blue'
    case '|1⟩': return 'purple'
    case '|+⟩': return 'green'
    case '|−⟩': return 'orange'
    default: return 'blue'
  }
}

/** CSS colour value for a photon colour token. */
export function photonCSSColour(colour: PhotonColour): string {
  switch (colour) {
    case 'blue': return '#3b82f6'
    case 'purple': return '#8b5cf6'
    case 'green': return '#22c55e'
    case 'orange': return '#f59e0b'
    case 'red': return '#ef4444'
  }
}

/** Tailwind colour class for a photon colour token. */
export function photonTailwindColour(colour: PhotonColour): string {
  switch (colour) {
    case 'blue': return 'text-blue'
    case 'purple': return 'text-purple'
    case 'green': return 'text-nominal'
    case 'orange': return 'text-elevated'
    case 'red': return 'text-critical'
  }
}

/**
 * Create a photon from Alice's random bit and basis.
 */
export function createPhoton(index: number, bit: number, basis: number): ProtocolPhoton {
  const label = stateLabel(basis, bit)
  return {
    index,
    bit,
    basis,
    stateLabel: label,
    colour: photonColour(label, 'encoded', false),
    position: 0,
    status: 'encoded',
    owner: 'alice',

    bobBasis: null,
    bobBit: null,
    basisMatch: null,

    eveIntercepted: false,
    eveBasis: null,
    eveBit: null,
    evePassive: false,
    errorIntroduced: false,
  }
}

/**
 * Measure a photon in Bob's basis.
 *
 * If Bob's basis matches Alice's, he gets the correct bit.
 * If not, the result is random (50/50).
 * If Eve intercepted and re-sent with wrong basis, the bit may be wrong
 * even when Bob's basis matches Alice's.
 */
export function measurePhoton(photon: ProtocolPhoton, bobBasis: number): ProtocolPhoton {
  const basisMatch = photon.basis === bobBasis

  let bobBit: number
  if (basisMatch) {
    // If Eve intercepted with wrong basis and re-sent, 50% chance of error
    if (photon.eveIntercepted && !photon.evePassive && photon.eveBasis !== photon.basis) {
      bobBit = Math.random() < 0.5 ? photon.bit : 1 - photon.bit
    } else {
      bobBit = photon.bit
    }
  } else {
    // Random result when bases don't match
    bobBit = Math.random() < 0.5 ? 0 : 1
  }

  const errorIntroduced = basisMatch && bobBit !== photon.bit

  return {
    ...photon,
    bobBasis,
    bobBit,
    basisMatch,
    status: 'measured',
    owner: 'bob',
    colour: photonColour(photon.stateLabel, errorIntroduced ? 'error' : 'measured', photon.eveIntercepted),
    errorIntroduced,
    position: 1,
  }
}
