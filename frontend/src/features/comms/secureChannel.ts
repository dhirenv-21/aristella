/**
 * The classical channel Alice and Bob use *after* BB84 has finished.
 *
 * The point of key distribution is that you only do it once. Once the two
 * stations hold identical secret bits, everything else is ordinary
 * cryptography over an ordinary link — so this module deliberately does not
 * touch the protocol engine, does not re-run a single photon, and cannot
 * advance the laboratory state. It takes the key that already exists and uses
 * it.
 *
 * Two things make it worth building rather than faking:
 *
 * 1. **The ciphertext is real.** Messages are sealed with AES-256-GCM under a
 *    key derived from the distilled BB84 bits. A window that never received
 *    those bits — Eve's — receives the same frames and cannot open any of them.
 *    Signing in as Eve and watching the conversation arrive as unreadable hex is
 *    the most direct statement this application can make.
 *
 * 2. **The key is finite.** Every message is charged against the number of
 *    secret bits the run actually produced, using one-time-pad accounting: one
 *    key bit per plaintext bit. AES-GCM does not consume key material that way —
 *    the budget is a teaching device, and the interface says so — but it makes
 *    the thing BB84 is scarce *in* visible, and it is why the conversation
 *    eventually asks for another run instead of pretending a key lasts forever.
 *
 * The transport is a `BroadcastChannel`: every station in this demo is a tab in
 * one browser, so the frames reach the other windows without inventing a
 * backend endpoint the protocol does not need.
 */

import type { Role } from '@/types'

/** One sealed frame on the classical wire. Nothing here is readable without the key. */
export interface SealedMessage {
  id: string
  from: Role
  at: number
  /** Base64 AES-GCM nonce. */
  iv: string
  /** Base64 ciphertext, tag included. */
  body: string
  /** Plaintext length in bits, charged against the key budget. */
  cost: number
}

export interface OpenedMessage extends SealedMessage {
  /** `null` when this station cannot open the frame — Eve's normal case. */
  plaintext: string | null
}

/* --- key derivation -------------------------------------------------------- */

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/**
 * Turn the distilled key bits into an AES key.
 *
 * The bits come from the server identically for Alice and Bob and as an empty
 * string for anyone else, so entitlement is decided upstream: this function
 * simply cannot produce a key without them.
 */
export async function deriveChannelKey(
  keyBits: string,
  sessionId: string,
): Promise<CryptoKey | null> {
  if (!keyBits || !globalThis.crypto?.subtle) return null
  try {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      encoder.encode(`quantumsolve:${sessionId}:${keyBits}`),
    )
    return await crypto.subtle.importKey('raw', digest, 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ])
  } catch {
    return null
  }
}

const toBase64 = (bytes: ArrayBuffer): string => {
  const view = new Uint8Array(bytes)
  let binary = ''
  for (let i = 0; i < view.length; i += 1) binary += String.fromCharCode(view[i] as number)
  return btoa(binary)
}

const fromBase64 = (value: string): Uint8Array<ArrayBuffer> => {
  const binary = atob(value)
  const bytes = new Uint8Array(new ArrayBuffer(binary.length))
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export async function seal(
  key: CryptoKey,
  from: Role,
  plaintext: string,
): Promise<SealedMessage> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const body = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(plaintext),
  )
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    from,
    at: Date.now(),
    iv: toBase64(iv.buffer),
    body: toBase64(body),
    cost: new Blob([plaintext]).size * 8,
  }
}

export async function open(
  key: CryptoKey | null,
  message: SealedMessage,
): Promise<string | null> {
  if (!key) return null
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(message.iv) },
      key,
      fromBase64(message.body),
    )
    return decoder.decode(plain)
  } catch {
    // A frame that will not authenticate is not an error to recover from — it is
    // the answer. Somebody without the key wrote it, or somebody tampered.
    return null
  }
}

/** First bytes of the ciphertext, for the hex readout Eve gets instead of words. */
export const hexPreview = (message: SealedMessage, bytes = 18): string =>
  Array.from(fromBase64(message.body).slice(0, bytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(' ')

/* --- transport ------------------------------------------------------------- */

type Listener = (message: SealedMessage) => void

/**
 * Frames already seen, per laboratory session.
 *
 * Persisted to `localStorage` rather than held in memory, and that choice is
 * the interesting one. A window that opens after the conversation started would
 * otherwise see an empty panel — but a wire does not work that way. Anyone
 * tapping a link has a *recording*, and Eve arriving late and finding a full
 * transcript she cannot read is a truer picture than Eve finding nothing.
 *
 * Only sealed frames are stored. There is no point at which plaintext is
 * written anywhere, so a station without the key gains exactly nothing from
 * having the log.
 *
 * `localStorage` and not `sessionStorage` deliberately: this is the one thing
 * in the application that is *supposed* to be shared between the tabs, because
 * the tabs are standing in for stations on a common wire.
 */
const STORE_PREFIX = 'quantumsolve.wire.'

/** Bounded: a demo left running all afternoon should not grow without limit. */
const MAX_FRAMES = 200

export const transcriptFor = (sessionId: string): SealedMessage[] => {
  try {
    const raw = window.localStorage.getItem(`${STORE_PREFIX}${sessionId}`)
    return raw ? (JSON.parse(raw) as SealedMessage[]) : []
  } catch {
    // Private mode, a full quota, or a frame written by an older build: the
    // live channel still works, latecomers simply start from now.
    return []
  }
}

const remember = (sessionId: string, message: SealedMessage): void => {
  const existing = transcriptFor(sessionId)
  if (existing.some((m) => m.id === message.id)) return
  try {
    window.localStorage.setItem(
      `${STORE_PREFIX}${sessionId}`,
      JSON.stringify([...existing, message].slice(-MAX_FRAMES)),
    )
  } catch {
    /* the frame still reaches every open window; only the recording is lost */
  }
}

/**
 * A per-session wire. Frames are broadcast to every other window on this
 * origin, and echoed locally because `BroadcastChannel` deliberately does not
 * deliver to the sender.
 */
export class SecureWire {
  private channel: BroadcastChannel | null = null
  private readonly listeners = new Set<Listener>()
  private readonly sessionId: string

  constructor(sessionId: string) {
    this.sessionId = sessionId
    if (typeof BroadcastChannel === 'undefined') return
    this.channel = new BroadcastChannel(`quantumsolve.chat.${sessionId}`)
    this.channel.onmessage = (event: MessageEvent<SealedMessage>) => {
      const message = event.data
      if (!message?.id) return
      remember(this.sessionId, message)
      for (const listener of this.listeners) listener(message)
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  publish(message: SealedMessage): void {
    remember(this.sessionId, message)
    this.channel?.postMessage(message)
    for (const listener of this.listeners) listener(message)
  }

  close(): void {
    this.listeners.clear()
    this.channel?.close()
    this.channel = null
  }
}
