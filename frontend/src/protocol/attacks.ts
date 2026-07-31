/**
 * Attack simulation logic for the BB84 protocol.
 *
 * Each function simulates Eve's interaction with a photon under a specific
 * attack strategy, returning the modified photon and any side-effects.
 */

import type { ProtocolPhoton } from './types'

/**
 * Intercept-resend attack.
 *
 * Eve measures the photon in a randomly chosen basis, then re-sends a new
 * photon in the same basis. If Eve guesses wrong, she introduces a 25% QBER.
 */
export function simulateInterceptResend(
  photon: ProtocolPhoton,
  eveBasis: number,
): ProtocolPhoton {
  // Eve measures: if wrong basis, 50% chance of getting wrong bit
  const correctGuess = eveBasis === photon.basis
  const eveBit = correctGuess
    ? photon.bit
    : Math.random() < 0.5
      ? photon.bit
      : 1 - photon.bit

  return {
    ...photon,
    eveIntercepted: true,
    eveBasis,
    eveBit,
    evePassive: false,
    // Error occurs when Eve guessed wrong basis AND re-sends wrong state
    // The actual error is determined at Bob's measurement time
  }
}

/**
 * Fractional intercept-resend.
 *
 * Eve only intercepts a fraction of the photons to stay below the QBER
 * threshold. The fraction controls her greed vs stealth tradeoff.
 */
export function simulateFractionalIntercept(
  photon: ProtocolPhoton,
  fraction: number,
): ProtocolPhoton {
  if (Math.random() > fraction) {
    // Photon passes through unmolested
    return photon
  }
  // Intercept with random basis
  const eveBasis = Math.random() < 0.5 ? 0 : 1
  return simulateInterceptResend(photon, eveBasis)
}

/**
 * Beam-splitting attack.
 *
 * Eve passively splits off a copy of the photon. This doesn't disturb the
 * original photon (QBER stays near zero), but Eve can measure her copy later
 * once Alice and Bob reveal their bases. Eve gains partial information without
 * detection — privacy amplification is the defense.
 */
export function simulateBeamSplit(photon: ProtocolPhoton): ProtocolPhoton {
  return {
    ...photon,
    eveIntercepted: true,
    eveBasis: null, // Eve measures later
    eveBit: null,   // Unknown until bases are revealed
    evePassive: true,
    // No error introduced — that's why this attack is dangerous
  }
}

/**
 * Noise injection attack.
 *
 * Eve injects random noise into the quantum channel without actually
 * intercepting the photon. This raises QBER but doesn't give Eve information.
 * It's a denial-of-service strategy.
 */
export function simulateNoiseInjection(
  photon: ProtocolPhoton,
  noiseLevel: number,
): ProtocolPhoton {
  if (Math.random() > noiseLevel) {
    return photon
  }
  // Random disturbance — doesn't give Eve any information
  return {
    ...photon,
    eveIntercepted: true,
    eveBasis: null,
    eveBit: null,
    evePassive: false,
    errorIntroduced: true,
  }
}

/**
 * Man-in-the-middle attack.
 *
 * Eve creates two separate quantum channels:
 *   Alice → Eve (as fake Bob) → Eve (as fake Alice) → Bob
 *
 * QBER will look perfect because Eve has independent sessions with each party.
 * The attack is detected by HMAC authentication on the classical channel,
 * NOT by QBER.
 */
export function simulateMITM(photon: ProtocolPhoton): ProtocolPhoton {
  // Eve intercepts everything and runs her own session with Bob
  const eveBasis = Math.random() < 0.5 ? 0 : 1
  const eveBit = eveBasis === photon.basis
    ? photon.bit
    : Math.random() < 0.5 ? 0 : 1

  return {
    ...photon,
    eveIntercepted: true,
    eveBasis,
    eveBit,
    evePassive: false,
    // In MITM, Eve re-encodes perfectly for Bob using her own basis
    // so QBER isn't affected — detection is via authentication
  }
}

/**
 * Apply the configured attack to a photon.
 */
export function applyAttack(
  photon: ProtocolPhoton,
  strategy: string,
  strength: number,
): ProtocolPhoton {
  switch (strategy) {
    case 'none':
      return photon
    case 'intercept_resend': {
      const eveBasis = Math.random() < 0.5 ? 0 : 1
      return simulateInterceptResend(photon, eveBasis)
    }
    case 'fractional_intercept':
      return simulateFractionalIntercept(photon, strength)
    case 'beam_splitting':
      return simulateBeamSplit(photon)
    case 'noise_injection':
      return simulateNoiseInjection(photon, strength)
    case 'mitm':
      return simulateMITM(photon)
    default:
      return photon
  }
}

/**
 * Calculate the expected QBER for a given attack.
 */
export function expectedQBER(strategy: string, strength: number, channelNoise: number): number {
  const base = channelNoise
  switch (strategy) {
    case 'none':
      return base
    case 'intercept_resend':
      return base + 0.25 // Full intercept-resend always adds ~25%
    case 'fractional_intercept':
      return base + 0.25 * strength // Proportional to fraction intercepted
    case 'noise_injection':
      return base + 0.5 * strength // Noise directly adds errors
    case 'beam_splitting':
      return base // No QBER increase
    case 'mitm':
      return base // No QBER increase (detected by auth)
    default:
      return base
  }
}
