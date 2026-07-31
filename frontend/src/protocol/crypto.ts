/**
 * Pure cryptographic functions for the BB84 protocol.
 * No React, no DOM — pure math.
 */

/**
 * Generate `n` random bits (0 or 1).
 */
export function generateRandomBits(n: number): number[] {
  const bits: number[] = []
  for (let i = 0; i < n; i++) {
    bits.push(Math.random() < 0.5 ? 0 : 1)
  }
  return bits
}

/**
 * Generate `n` random bases.
 * 0 = rectilinear (+), 1 = diagonal (×).
 */
export function generateRandomBases(n: number): number[] {
  const bases: number[] = []
  for (let i = 0; i < n; i++) {
    bases.push(Math.random() < 0.5 ? 0 : 1)
  }
  return bases
}

/**
 * Compare Alice's and Bob's bases.
 * Returns indices where they match and where they don't.
 */
export function compareBases(
  aliceBases: number[],
  bobBases: number[],
): { matches: number[]; mismatches: number[] } {
  const matches: number[] = []
  const mismatches: number[] = []
  const n = Math.min(aliceBases.length, bobBases.length)
  for (let i = 0; i < n; i++) {
    if (aliceBases[i] === bobBases[i]) {
      matches.push(i)
    } else {
      mismatches.push(i)
    }
  }
  return { matches, mismatches }
}

/**
 * Extract a sifted key from the full bit string using the matching indices.
 */
export function siftKey(bits: number[], matches: number[]): number[] {
  return matches.map((i) => bits[i]!)
}

/**
 * Estimate QBER by publicly sacrificing a random subset of the sifted key.
 *
 * @param aliceSifted Alice's sifted key bits
 * @param bobSifted Bob's sifted key bits
 * @param sampleFraction Fraction of the sifted key to sample (default 0.2)
 */
export function sampleQBER(
  aliceSifted: number[],
  bobSifted: number[],
  sampleFraction = 0.2,
): { qber: number; errors: number; sampleSize: number } {
  const n = Math.min(aliceSifted.length, bobSifted.length)
  const sampleSize = Math.max(1, Math.floor(n * sampleFraction))

  // Select random sample indices
  const indices = Array.from({ length: n }, (_, i) => i)
  shuffleInPlace(indices)
  const sample = indices.slice(0, sampleSize)

  let errors = 0
  for (const i of sample) {
    if (aliceSifted[i] !== bobSifted[i]) errors++
  }

  return {
    qber: sampleSize > 0 ? errors / sampleSize : 0,
    errors,
    sampleSize,
  }
}

/**
 * Reconcile Bob's key against Alice's.
 *
 * A real system would run Cascade or an LDPC code over the public channel; the
 * observable outcome is the same — Bob's key converges on Alice's, and every
 * correction costs information to any listener. We report that count so the
 * funnel can show the leak honestly instead of pretending correction is free.
 */
export function errorCorrection(
  aliceKey: number[],
  bobKey: number[],
): { key: number[]; corrections: number } {
  let corrections = 0
  const key = aliceKey.map((bit, i) => {
    if (bobKey[i] !== undefined && bobKey[i] !== bit) corrections += 1
    return bit
  })
  return { key, corrections }
}

/**
 * Privacy amplification via universal hashing.
 * Shortens the key to remove any information Eve may have.
 *
 * @param key The error-corrected key
 * @param eveInfoFraction Estimated fraction of the key Eve knows
 */
export function privacyAmplification(
  key: number[],
  eveInfoFraction: number,
): number[] {
  // Compress: remove eveInfoFraction + safety margin
  const retainFraction = Math.max(0, 1 - eveInfoFraction - 0.05)
  const finalLength = Math.max(1, Math.floor(key.length * retainFraction))

  // Simple hash simulation: XOR pairs of bits
  const result: number[] = []
  for (let i = 0; i < finalLength; i++) {
    const idx1 = i % key.length
    const idx2 = (i * 7 + 3) % key.length
    result.push(key[idx1]! ^ key[idx2]!)
  }
  return result
}

/**
 * One-time pad encryption.
 * XORs each character's code with key bits (8 bits per character).
 */
export function otp(plaintext: string, key: number[]): string {
  const bytes: number[] = []
  for (let i = 0; i < plaintext.length; i++) {
    let charCode = plaintext.charCodeAt(i)
    for (let bit = 7; bit >= 0; bit--) {
      const keyIdx = i * 8 + (7 - bit)
      if (keyIdx < key.length) {
        const keyBit = key[keyIdx]!
        if (keyBit) charCode ^= (1 << bit)
      }
    }
    bytes.push(charCode)
  }
  return bytes.map((b) => String.fromCharCode(b)).join('')
}

/**
 * OTP decryption (same as encryption — XOR is its own inverse).
 */
export function otpDecrypt(ciphertext: string, key: number[]): string {
  return otp(ciphertext, key)
}

/**
 * Convert a string to a binary bit array (8 bits per character).
 */
export function textToBits(text: string): number[] {
  const bits: number[] = []
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    for (let bit = 7; bit >= 0; bit--) {
      bits.push((code >> bit) & 1)
    }
  }
  return bits
}

/**
 * Convert a bit array back to a string (8 bits per character).
 */
export function bitsToText(bits: number[]): string {
  const chars: string[] = []
  for (let i = 0; i < bits.length; i += 8) {
    let code = 0
    for (let bit = 0; bit < 8 && i + bit < bits.length; bit++) {
      code = (code << 1) | (bits[i + bit] ?? 0)
    }
    if (code > 0) chars.push(String.fromCharCode(code))
  }
  return chars.join('')
}

/**
 * Calculate how many key bits are needed to encrypt a plaintext.
 */
export function requiredKeyBits(plaintext: string): number {
  return plaintext.length * 8
}

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

function shuffleInPlace<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!]
  }
}
